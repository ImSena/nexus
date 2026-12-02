import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';

import type { EnvironmentVariables } from '../config/env.validation.js';

@Module({
  imports: [
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],

      useFactory: (config: ConfigService<EnvironmentVariables, true>) => {
        const host = config.get('MONGO_HOST', { infer: true });
        const port = config.get('MONGO_PORT', { infer: true });
        const database = config.get('MONGO_DATABASE', {
          infer: true,
        });

        return {
          uri: `mongodb://${host}:${port}/${database}`,

          user: config.get('MONGO_APP_USER', { infer: true }),
          pass: config.get('MONGO_APP_PASSWORD', { infer: true }),

          authSource: database,

          replicaSet: config.get('MONGO_REPLICA_SET', {
            infer: true,
          }),

          directConnection: config.get('MONGO_DIRECT_CONNECTION', {
            infer: true,
          }),

          serverSelectionTimeoutMS: 5000,
          retryAttempts: 3,
          retryDelay: 1000,
        };
      },
    }),
  ],
})
export class DatabaseModule {}
