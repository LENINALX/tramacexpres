import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AUDIT_QUEUE } from './messaging.constants.js';
import { RabbitService, type IncomingMessage } from './rabbit.service.js';

/**
 * Segundo suscriptor del MISMO evento (Pub/Sub): recibe una copia de todo lo que se
 * publica, independientemente de lo que haga el consumidor de notificaciones.
 * Aquí solo registra en el log; en un sistema real iría a un servicio de analítica.
 */
@Injectable()
export class AuditConsumer implements OnModuleInit {
  private readonly logger = new Logger('AuditConsumer');
  private readonly instance: string;

  constructor(
    private readonly rabbit: RabbitService,
    config: ConfigService,
  ) {
    this.instance = config.get('INSTANCE_NAME', 'backend');
  }

  async onModuleInit() {
    await this.rabbit.registerConsumer({
      queue: AUDIT_QUEUE,
      name: 'audit',
      handler: async (msg: IncomingMessage) => {
        this.logger.log(
          `[${this.instance}] AUDITORÍA ${msg.routingKey} ${JSON.stringify(msg.payload)}`,
        );
      },
    });
  }
}
