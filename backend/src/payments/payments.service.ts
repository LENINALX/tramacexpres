import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { ROUTING } from '../messaging/messaging.constants.js';
import { OutboxService } from '../messaging/outbox.service.js';
import { Order } from '../orders/order.entity.js';
import { OrdersService } from '../orders/orders.service.js';
import type { CreatePaymentDto } from './dto/create-payment.dto.js';
import { Payment } from './payment.entity.js';

@Injectable()
export class PaymentsService {
  constructor(
    @InjectRepository(Payment) private readonly payments: Repository<Payment>,
    private readonly ordersService: OrdersService,
    private readonly dataSource: DataSource,
    private readonly outbox: OutboxService,
  ) {}

  async pay(userId: number, dto: CreatePaymentDto) {
    const order = await this.ordersService.findOwned(dto.orderId, userId);

    // Marcar pagado + guardar el pago + guardar el evento: TODO o NADA (una transacción).
    return this.dataSource.transaction(async (manager) => {
      const result = await manager.update(
        Order,
        { id: order.id, status: 'pending' },
        { status: 'paid' },
      );
      if (!result.affected) {
        throw new BadRequestException(
          `El pedido #${order.id} no está pendiente de pago`,
        );
      }
      const payment = await manager.save(
        manager.create(Payment, {
          orderId: order.id,
          userId,
          amount: order.total,
          method: dto.method,
        }),
      );
      await this.outbox.add(manager, ROUTING.PAYMENT_APPROVED, {
        orderId: order.id,
        paymentId: payment.id,
        userId,
        amount: order.total,
      });
      return payment;
    });
  }

  findForUser(userId: number) {
    return this.payments.find({ where: { userId }, order: { id: 'DESC' } });
  }
}
