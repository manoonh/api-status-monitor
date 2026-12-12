import { existsSync } from 'node:fs';
import { z } from 'zod';
if (existsSync('.env')) process.loadEnvFile('.env');
const schema = z.object({
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_PATH: z.string().default('./data/monitor.sqlite'),
  CHECK_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(5),
  MAX_ENDPOINTS: z.coerce.number().int().min(1).max(1000).default(100),
  ENABLE_DEMO: z.enum(['true', 'false']).default('true'),
});
export function readEnvironment() {
  const value = schema.parse(process.env);
  return {
    host: value.HOST,
    port: value.PORT,
    databasePath: value.DATABASE_PATH,
    concurrency: value.CHECK_CONCURRENCY,
    maxEndpoints: value.MAX_ENDPOINTS,
    enableDemo: value.ENABLE_DEMO === 'true',
  };
}
