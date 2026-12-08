import { CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

/**
 * Registro de mensajes ya procesados por cada consumidor (idempotencia).
 * Con entrega "at-least-once" un mensaje puede llegar repetido; la clave primaria
 * (messageId + consumer) impide procesarlo dos veces.
 */
@Entity('processed_messages')
export class ProcessedMessage {
  @PrimaryColumn({ name: 'message_id', type: 'varchar', length: 64 })
  messageId: string;

  @PrimaryColumn({ type: 'varchar', length: 100 })
  consumer: string;

  @CreateDateColumn({ name: 'processed_at', type: 'timestamptz' })
  processedAt: Date;
}
