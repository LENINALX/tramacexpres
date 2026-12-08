import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FilesService } from '../files/files.service.js';
import { HealthController } from './health.controller.js';

describe('HealthController', () => {
  const query = vi.fn();
  const checkFiles = vi.fn();
  let controller: HealthController;

  beforeEach(async () => {
    query.mockReset().mockResolvedValue([]);
    checkFiles.mockReset().mockResolvedValue('up');

    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        {
          provide: ConfigService,
          useValue: {
            get: vi.fn((key: string) =>
              key === 'PORT' ? '3001' : 'backend-1',
            ),
          },
        },
        { provide: DataSource, useValue: { query } },
        { provide: FilesService, useValue: { check: checkFiles } },
      ],
    }).compile();

    controller = moduleRef.get(HealthController);
  });

  it('reports ok when the database and file service are available', async () => {
    await expect(controller.check()).resolves.toMatchObject({
      status: 'fallo intencional',
      instance: 'backend-1',
      port: 3001,
      database: 'up',
      files: 'up',
    });
  });

  it('reports degraded when the database is unavailable', async () => {
    query.mockRejectedValue(new Error('Database unavailable'));

    await expect(controller.check()).resolves.toMatchObject({
      status: 'degraded',
      database: 'down',
      files: 'up',
    });
  });
});
