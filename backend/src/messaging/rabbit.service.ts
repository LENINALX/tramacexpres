import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  connect,
  type ChannelModel,
  type ConfirmChannel,
  type ConsumeMessage,
} from 'amqplib';
import {
  AUDIT_DLQ,
  AUDIT_QUEUE,
  DLX_EXCHANGE,
  EVENTS_EXCHANGE,
  NOTIFICATIONS_DLQ,
  NOTIFICATIONS_QUEUE,
  ROUTING,
} from './messaging.constants.js';

export interface IncomingMessage<T = unknown> {
  messageId: string;
  routingKey: string;
  payload: T;
  /** Número de reintentos que ya tuvo este mensaje (0 = primera entrega). */
  attempt: number;
}
export type MessageHandler = (message: IncomingMessage) => Promise<void>;

interface ConsumerRegistration {
  queue: string;
  name: string;
  handler: MessageHandler;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Envuelve la conexión con RabbitMQ:
 *  - se conecta en segundo plano y reintenta (el backend arranca aunque el broker esté caído);
 *  - declara exchanges, colas y Dead Letter Queues;
 *  - publica con confirmación del broker (publisher confirms);
 *  - consume con ACK manual, reintentos y envío a la DLQ.
 */
@Injectable()
export class RabbitService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('RabbitMQ');
  private connection?: ChannelModel;
  private channel?: ConfirmChannel;
  private readonly consumers: ConsumerRegistration[] = [];
  private reconnectTimer?: NodeJS.Timeout;
  private closing = false;

  private readonly url: string;
  private readonly maxRetries: number;
  private readonly retryDelayMs: number;

  constructor(config: ConfigService) {
    this.url = config.get('RABBITMQ_URL', 'amqp://guest:guest@localhost:5672');
    this.maxRetries = Number(config.get('MQ_MAX_RETRIES', 3));
    this.retryDelayMs = Number(config.get('MQ_RETRY_DELAY_MS', 1000));
  }

  get connected(): boolean {
    return this.channel !== undefined;
  }

  onModuleInit() {
    // No se espera: si RabbitMQ está apagado, la API sigue funcionando y los
    // eventos se acumulan en la tabla outbox hasta que el broker vuelva.
    void this.connectWithRetry();
  }

  async onModuleDestroy() {
    this.closing = true;
    clearTimeout(this.reconnectTimer);
    await this.channel?.close().catch(() => undefined);
    await this.connection?.close().catch(() => undefined);
  }

  /** Un consumidor se registra una vez; se (re)activa solo en cada reconexión. */
  async registerConsumer(registration: ConsumerRegistration) {
    this.consumers.push(registration);
    if (this.channel) await this.startConsumer(this.channel, registration);
  }

  /** Publica un evento y espera la confirmación del broker. Lanza error si no está conectado. */
  publish(
    routingKey: string,
    payload: unknown,
    messageId: string,
  ): Promise<void> {
    const channel = this.channel;
    if (!channel)
      return Promise.reject(new Error('RabbitMQ no está conectado'));
    return new Promise<void>((resolve, reject) => {
      channel.publish(
        EVENTS_EXCHANGE,
        routingKey,
        Buffer.from(JSON.stringify(payload)),
        {
          persistent: true, // el mensaje se guarda en disco
          messageId,
          contentType: 'application/json',
          timestamp: Math.floor(Date.now() / 1000),
        },
        (err) => (err ? reject(err) : resolve()),
      );
    });
  }

  /** Mensajes y consumidores por cola (para el endpoint de estado). */
  async queueStats() {
    const channel = this.channel;
    if (!channel) return null;
    const stats: Record<string, { messages: number; consumers: number }> = {};
    for (const queue of [
      NOTIFICATIONS_QUEUE,
      NOTIFICATIONS_DLQ,
      AUDIT_QUEUE,
      AUDIT_DLQ,
    ]) {
      const { messageCount, consumerCount } = await channel.checkQueue(queue);
      stats[queue] = { messages: messageCount, consumers: consumerCount };
    }
    return stats;
  }

  // ───────────────────────── internos ─────────────────────────

  private async connectWithRetry() {
    if (this.closing) return;
    try {
      const connection = await connect(this.url);
      connection.on('error', (err: Error) =>
        this.logger.warn(`Error de conexión: ${err.message}`),
      );
      connection.on('close', () => {
        this.logger.warn('Conexión cerrada; se reintentará');
        this.channel = undefined;
        this.connection = undefined;
        this.scheduleReconnect();
      });
      const channel = await connection.createConfirmChannel();
      channel.on('error', (err: Error) =>
        this.logger.warn(`Error de canal: ${err.message}`),
      );
      await this.assertTopology(channel);
      await channel.prefetch(10);
      this.connection = connection;
      this.channel = channel;
      this.logger.log('Conectado a RabbitMQ y topología declarada');
      for (const consumer of this.consumers) {
        await this.startConsumer(channel, consumer);
      }
    } catch (err) {
      this.logger.warn(
        `No se pudo conectar a RabbitMQ (${(err as Error).message}). Reintento en 5 s`,
      );
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect() {
    if (this.closing) return;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => void this.connectWithRetry(), 5000);
  }

  private async assertTopology(ch: ConfirmChannel) {
    // Exchange principal (Pub/Sub por routing key) y exchange de mensajes muertos.
    await ch.assertExchange(EVENTS_EXCHANGE, 'topic', { durable: true });
    await ch.assertExchange(DLX_EXCHANGE, 'direct', { durable: true });

    const withDlq = (dlq: string) => ({
      durable: true,
      arguments: {
        'x-dead-letter-exchange': DLX_EXCHANGE,
        'x-dead-letter-routing-key': dlq,
      },
    });

    // Cola de notificaciones: SOLO los eventos que generan una notificación.
    await ch.assertQueue(NOTIFICATIONS_QUEUE, withDlq(NOTIFICATIONS_DLQ));
    await ch.bindQueue(
      NOTIFICATIONS_QUEUE,
      EVENTS_EXCHANGE,
      ROUTING.ORDER_CREATED,
    );
    await ch.bindQueue(
      NOTIFICATIONS_QUEUE,
      EVENTS_EXCHANGE,
      ROUTING.PAYMENT_APPROVED,
    );

    // Cola de auditoría: otro suscriptor, recibe una copia de TODOS los eventos (#).
    await ch.assertQueue(AUDIT_QUEUE, withDlq(AUDIT_DLQ));
    await ch.bindQueue(AUDIT_QUEUE, EVENTS_EXCHANGE, '#');

    // Dead Letter Queues.
    for (const dlq of [NOTIFICATIONS_DLQ, AUDIT_DLQ]) {
      await ch.assertQueue(dlq, { durable: true });
      await ch.bindQueue(dlq, DLX_EXCHANGE, dlq);
    }
  }

  private async startConsumer(ch: ConfirmChannel, reg: ConsumerRegistration) {
    await ch.consume(reg.queue, (msg) => void this.handle(ch, reg, msg), {
      noAck: false, // ACK manual: el mensaje no se borra hasta confirmarlo
    });
    this.logger.log(`Consumidor "${reg.name}" escuchando ${reg.queue}`);
  }

  private async handle(
    ch: ConfirmChannel,
    reg: ConsumerRegistration,
    msg: ConsumeMessage | null,
  ) {
    if (!msg) return; // el broker canceló el consumidor
    const attempt = Number(msg.properties.headers?.['x-retry-count'] ?? 0);
    const messageId =
      msg.properties.messageId ?? `${reg.queue}:${msg.fields.deliveryTag}`;
    try {
      await reg.handler({
        messageId,
        routingKey: msg.fields.routingKey,
        payload: JSON.parse(msg.content.toString()),
        attempt,
      });
      ch.ack(msg); // éxito → el broker elimina el mensaje
    } catch (err) {
      const reason = (err as Error).message;
      if (attempt + 1 < this.maxRetries) {
        this.logger.warn(
          `[${reg.name}] falló ${messageId} (intento ${attempt + 1}/${this.maxRetries}): ${reason}. Se reintenta`,
        );
        await sleep(this.retryDelayMs * (attempt + 1)); // espera creciente
        ch.sendToQueue(reg.queue, msg.content, {
          persistent: true,
          messageId,
          contentType: msg.properties.contentType,
          headers: { ...msg.properties.headers, 'x-retry-count': attempt + 1 },
        });
        ch.ack(msg);
      } else {
        this.logger.error(
          `[${reg.name}] ${messageId} agotó ${this.maxRetries} intentos → Dead Letter Queue. Motivo: ${reason}`,
        );
        ch.nack(msg, false, false); // requeue=false → va al DLX → *.dlq
      }
    }
  }
}
