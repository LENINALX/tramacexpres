import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Patrón Transactional Outbox.
 * El evento se guarda en la MISMA transacción que el pedido/pago. Un publicador
 * lo envía después al broker. Así nunca hay un pedido sin evento (ni al revés).
 */
@Entity('outbox_events')
export class OutboxEvent {
  /** Se usa como messageId del mensaje: sirve para detectar duplicados en el consumidor. */
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'routing_key', type: 'varchar', length: 100 })
  routingKey: string;

  @Column({ type: 'jsonb' })
  payload: Record<string, unknown>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Index()
  @Column({ name: 'published_at', type: 'timestamptz', nullable: true })
  publishedAt: Date | null;
}
