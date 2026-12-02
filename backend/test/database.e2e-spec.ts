import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { getConnectionToken } from '@nestjs/mongoose';

import type { TestingModule } from '@nestjs/testing';
import type { Connection } from 'mongoose';

import { AppModule } from '../src/app.module.js';

describe('Database integration', () => {
  let moduleRef: TestingModule;
  let connection: Connection;
  let database: NonNullable<Connection['db']>;

  const suffix = randomUUID().replaceAll('-', '');

  const entitiesCollection = `infra_test_entities_${suffix}`;
  const auditsCollection = `infra_test_audits_${suffix}`;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    connection = moduleRef.get<Connection>(getConnectionToken());

    if (!connection.db) {
      throw new Error('MongoDB connection unavailable.');
    }

    database = connection.db;

    await database.createCollection(entitiesCollection);
    await database.createCollection(auditsCollection);
  }, 30000);

  afterAll(async () => {
    try {
      if (database) {
        for (const name of [entitiesCollection, auditsCollection]) {
          const cursor = database.listCollections({ name });

          if (await cursor.hasNext()) {
            await database.dropCollection(name);
          }
        }
      }
    } finally {
      await moduleRef?.close();
    }
  }, 30000);

  it('should establish a MongoDB connection', async () => {
    expect(connection.readyState).toBe(1);

    await expect(database.command({ ping: 1 })).resolves.toMatchObject({
      ok: 1,
    });
  });

  it('should commit a multi-document transaction', async () => {
    const session = await connection.startSession();

    try {
      const entities = database.collection(entitiesCollection);

      const audits = database.collection(auditsCollection);

      await session.withTransaction(async () => {
        await entities.insertOne({ operation: 'commit' }, { session });

        await audits.insertOne({ operation: 'commit' }, { session });
      });

      expect(
        await entities.countDocuments({
          operation: 'commit',
        }),
      ).toBe(1);

      expect(
        await audits.countDocuments({
          operation: 'commit',
        }),
      ).toBe(1);
    } finally {
      await session.endSession();
    }
  });

  it('should rollback a multi-document transaction', async () => {
    const session = await connection.startSession();

    try {
      const entities = database.collection(entitiesCollection);

      const audits = database.collection(auditsCollection);

      await expect(
        session.withTransaction(async () => {
          await entities.insertOne({ operation: 'rollback' }, { session });

          await audits.insertOne({ operation: 'rollback' }, { session });

          throw new Error('Forced transaction failure.');
        }),
      ).rejects.toThrow('Forced transaction failure.');

      expect(
        await entities.countDocuments({
          operation: 'rollback',
        }),
      ).toBe(0);

      expect(
        await audits.countDocuments({
          operation: 'rollback',
        }),
      ).toBe(0);
    } finally {
      await session.endSession();
    }
  });
});
