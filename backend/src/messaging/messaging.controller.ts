import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsNull } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Auth } from '../common/auth.decorator.js';
import { OutboxEvent } from './outbox-event.entity.js';
import { RabbitService } from './rabbit.service.js';

@ApiTags('messaging')
@Controller('messaging')
export class MessagingController {
  constructor(
    private readonly rabbit: RabbitService,
    @InjectRepository(OutboxEvent)
    private readonly outbox: Repository<OutboxEvent>,
  ) {}

  /** Estado de la mensajería (solo admin): útil para la demostración. */
  @Get('status')
  @Auth('admin')
  async status() {
    const [pending, published] = await Promise.all([
      this.outbox.count({ where: { publishedAt: IsNull() } }),
      this.outbox.count(),
    ]);
    return {
      rabbitmq: this.rabbit.connected ? 'up' : 'down',
      outbox: { pendientesDePublicar: pending, total: published },
      colas: await this.rabbit.queueStats().catch(() => null),
    };
  }

}
