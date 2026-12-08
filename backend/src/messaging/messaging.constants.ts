/**
 * Topología de RabbitMQ (todo se declara al arrancar; es idempotente).
 *
 *   Productor ──► [ecommerce.events] (topic)
 *                      │  order.created / payment.approved
 *                      ├──► notifications.queue ──(falla N veces)──► [ecommerce.dlx] ──► notifications.dlq
 *                      └──► audit.queue         ──(falla N veces)──► [ecommerce.dlx] ──► audit.dlq
 *
 *  - notifications.queue: cola de trabajo (punto a punto). Si hay 2 instancias del
 *    backend consumiendo, cada mensaje lo procesa SOLO UNA (competing consumers).
 *  - audit.queue: otro suscriptor del mismo evento (Pub/Sub). Recibe una copia de TODO.
 */
export const EVENTS_EXCHANGE = 'ecommerce.events';
export const DLX_EXCHANGE = 'ecommerce.dlx';

export const NOTIFICATIONS_QUEUE = 'notifications.queue';
export const NOTIFICATIONS_DLQ = 'notifications.dlq';
export const AUDIT_QUEUE = 'audit.queue';
export const AUDIT_DLQ = 'audit.dlq';

export const ROUTING = {
  ORDER_CREATED: 'order.created',
  PAYMENT_APPROVED: 'payment.approved',
} as const;

export type RoutingKey = (typeof ROUTING)[keyof typeof ROUTING];

/** Payload de los eventos de dominio. */
export interface OrderCreatedEvent {
  orderId: number;
  userId: number;
  total: number;
}
export interface PaymentApprovedEvent {
  orderId: number;
  paymentId: number;
  userId: number;
  amount: number;
}
