import {
  type ExecutionContext,
  ValidationPipe,
} from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { JwtAuthGuard, RolesGuard } from '../common/auth.guards.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';

describe('Orders API JSON contract', () => {
  const ordersService = {
    create: vi.fn(),
    findForUser: vi.fn(),
    findAll: vi.fn(),
  };
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [OrdersController],
      providers: [{ provide: OrdersService, useValue: ordersService }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          context.switchToHttp().getRequest().user = {
            id: 25,
            name: 'Usuario de prueba',
            email: 'usuario@example.test',
            role: 'customer',
          };
          return true;
        },
      })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('accepts a valid order and serializes the JSON response', async () => {
    ordersService.create.mockResolvedValue({
      id: 501,
      userId: 25,
      status: 'pending',
      total: 71,
      items: [
        {
          id: 801,
          productId: 14,
          productName: 'Teclado de prueba',
          unitPrice: 35.5,
          quantity: 2,
        },
      ],
      createdAt: '2026-11-15T12:00:00.000Z',
    });

    const response = await request(app.getHttpServer())
      .post('/api/orders')
      .send({ items: [{ productId: 14, quantity: 2 }] })
      .expect(201);

    expect(response.body).toMatchObject({
      id: 501,
      userId: 25,
      status: 'pending',
      total: 71,
      items: [{ productId: 14, productName: 'Teclado de prueba', quantity: 2 }],
    });
    expect(ordersService.create).toHaveBeenCalledWith(25, {
      items: [{ productId: 14, quantity: 2 }],
    });
  });

  it('returns 400 when a required item field is missing and does not call the service', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/orders')
      .send({ items: [{ productId: 14 }] })
      .expect(400);

    expect(response.body.statusCode).toBe(400);
    expect(response.body.message).toContain(
      'items.0.quantity must be an integer number',
    );
    expect(ordersService.create).not.toHaveBeenCalled();
  });

  it('returns 400 for an invalid field type and does not call the service', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/orders')
      .send({ items: [{ productId: 14, quantity: 'muchos' }] })
      .expect(400);

    expect(response.body.statusCode).toBe(400);
    expect(response.body.message).toContain(
      'items.0.quantity must be an integer number',
    );
    expect(ordersService.create).not.toHaveBeenCalled();
  });
});
