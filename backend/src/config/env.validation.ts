import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535),

  MONGO_HOST: z.string().min(1),
  MONGO_PORT: z.coerce.number().int().min(1).max(65535),
  MONGO_DATABASE: z.string().min(1),
  MONGO_REPLICA_SET: z.string().min(1),

  MONGO_DIRECT_CONNECTION: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true'),

  MONGO_APP_USER: z.string().min(1),
  MONGO_APP_PASSWORD: z.string().min(1),
});

export type EnvironmentVariables = z.infer<typeof envSchema>;

export function validateEnv(
  config: Record<string, unknown>,
): EnvironmentVariables {
  const result = envSchema.safeParse(config);

  if (!result.success) {
    const errors = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('\n');

    throw new Error(`Invalid environment variables:\n${errors}`);
  }

  return result.data;
}
