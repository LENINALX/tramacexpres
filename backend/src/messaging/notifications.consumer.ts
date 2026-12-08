import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { Notification } from '../notifications/notification.entity.js';
import {
  NOTIFICATIONS_QUEUE,
  ROUTING,
  type OrderCreatedEvent,
  type PaymentApprovedEvent,
} from './messaging.constants.js';
import { ProcessedMessage } from './processed-message.entity.js';
import { RabbitService, type IncomingMessage } from './rabbit.service.js';

const CONSUMER = 'notifications';

/**
 * Cola de trabajo: convierte eventos en notificaciones para el usuario.
 * Es IDEMPOTENTE: si el mismo mensaje llega dos veces, la segunda se ignora.
 */
@Injectable()
export class NotificationsConsumer implements OnModuleInit {
  private readonly logger = new Logger('NotificationsConsumer');
  private readonly instance: string;
  private readonly simulateFailure: boolean;

  constructor(
    private readonly rabbit: RabbitService,
    private readonly dataSource: DataSource,
    config: ConfigService,
  ) {
    this.instance = config.get('INSTANCE_NAME', 'backend');
    // Para la demo de la Dead Letter Queue: SIMULATE_CONSUMER_FAILURE=true hace fallar siempre.
    this.simulateFailure = config.get('SIMULATE_CONSUMER_FAILURE') === 'true';
  }

  async onModuleInit() {
    await this.rabbit.registerConsumer({
      queue: NOTIFICATIONS_QUEUE,
      name: CONSUMER,
      handler: (msg) => this.process(msg),
    });
  }

  private async process(msg: IncomingMessage) {
    if (this.simulateFailure) {
      throw new Error('Fallo simulado (SIMULATE_CONSUMER_FAILURE=true)');
    }
    const text = this.buildText(msg);
    if (!text) {
      this.logger.warn(`Evento desconocido ${msg.routingKey}; se descarta`);
      return;
    }
    const userId = (msg.payload as { userId: number }).userId;

    await this.dataSource.transaction(async (manager) => {
      // Idempotencia: insertar la marca y la notificación en la MISMA transacción.
      const inserted = await manager
        .createQueryBuilder()
        .insert()
        .into(ProcessedMessage)
        .values({ messageId: msg.messageId, consumer: CONSUMER })
        .orIgnore()
        .execute();
      if (!inserted.raw?.length) {
        this.logger.warn(
          `Duplicado ${msg.messageId}: ya estaba procesado, se ignora`,
        );
        return;
      }
      await manager.save(
        manager.create(Notification, { userId, message: text }),
      );
      this.logger.log(
        `[${this.instance}] notificación creada (${msg.routingKey}, ${msg.messageId})`,
      );
    });
  }

  private buildText(msg: IncomingMessage): string | null {
    if (msg.routingKey === ROUTING.ORDER_CREATED) {
      const e = msg.payload as OrderCreatedEvent;
      return `Tu pedido #${e.orderId} fue registrado`;
    }
    if (msg.routingKey === ROUTING.PAYMENT_APPROVED) {
      const e = msg.payload as PaymentApprovedEvent;
      return `Pago del pedido #${e.orderId} aprobado`;
    }
    return null;
  }
}
