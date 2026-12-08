import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, type EntityManager, Repository } from 'typeorm';
import { OutboxEvent } from './outbox-event.entity.js';
import { RabbitService } from './rabbit.service.js';

@Injectable()
export class OutboxService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Outbox');
  private timer?: NodeJS.Timeout;
  private running = false;
  private readonly pollMs: number;

  constructor(
    @InjectRepository(OutboxEvent)
    private readonly outbox: Repository<OutboxEvent>,
    private readonly dataSource: DataSource,
    private readonly rabbit: RabbitService,
    config: ConfigService,
  ) {
    this.pollMs = Number(config.get('OUTBOX_POLL_MS', 2000));
  }

  /**
   * Guarda el evento DENTRO de la transacción del llamador (mismo `manager`).
   * Si la transacción falla, el evento tampoco se guarda.
   */
  async add(
    manager: EntityManager,
    routingKey: string,
    payload: Record<string, unknown>,
  ) {
    const event = manager.create(OutboxEvent, {
      routingKey,
      payload,
      publishedAt: null,
    });
    return manager.save(event);
  }

  onModuleInit() {
    this.timer = setInterval(() => void this.publishPending(), this.pollMs);
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  /**
   * Publica los eventos pendientes. `FOR UPDATE SKIP LOCKED` permite que las DOS
   * instancias del backend ejecuten este proceso sin publicar el mismo evento dos veces.
   */
  async publishPending() {
    if (this.running || !this.rabbit.connected) return;
    this.running = true;
    try {
      await this.dataSource.transaction(async (manager) => {
        const events = await manager
          .createQueryBuilder(OutboxEvent, 'o')
          .setLock('pessimistic_write')
          .setOnLocked('skip_locked')
          .where('o.published_at IS NULL')
          .orderBy('o.created_at', 'ASC')
          .limit(50)
          .getMany();
        for (const event of events) {
          await this.rabbit.publish(event.routingKey, event.payload, event.id);
          event.publishedAt = new Date();
          await manager.save(event);
          this.logger.log(`Publicado ${event.routingKey} (${event.id})`);
        }
      });
    } catch (err) {
      this.logger.warn(`No se pudo publicar: ${(err as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
