import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditConsumer } from './audit.consumer.js';
import { MessagingController } from './messaging.controller.js';
import { NotificationsConsumer } from './notifications.consumer.js';
import { OutboxEvent } from './outbox-event.entity.js';
import { OutboxService } from './outbox.service.js';
import { ProcessedMessage } from './processed-message.entity.js';
import { RabbitService } from './rabbit.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([OutboxEvent, ProcessedMessage])],
  controllers: [MessagingController],
  providers: [
    RabbitService,
    OutboxService,
    NotificationsConsumer,
    AuditConsumer,
  ],
  exports: [OutboxService],
})
export class MessagingModule {}
