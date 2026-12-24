import { registerAs } from '@nestjs/config';
import { NodeEnv, StorageDriver } from './env.validation';

const appConfig = registerAs('app', () => {
  const env = process.env;
  return {
    nodeEnv: (env.NODE_ENV as NodeEnv) ?? NodeEnv.Development,
    port: parseInt(env.PORT ?? '3001', 10),
    corsOrigins: (env.CORS_ORIGINS ?? 'http://localhost:3000')
      .split(',')
      .map((o) => o.trim()),
    jwt: {
      accessSecret: env.JWT_ACCESS_SECRET ?? '',
      accessTtl: env.JWT_ACCESS_TTL ?? '15m',
      refreshSecret: env.JWT_REFRESH_SECRET ?? '',
      refreshTtl: env.JWT_REFRESH_TTL ?? '7d',
    },
    storage: {
      driver: (env.STORAGE_DRIVER as StorageDriver) ?? StorageDriver.Local,
      localPath: env.STORAGE_LOCAL_PATH ?? './storage',
      s3: {
        bucket: env.STORAGE_S3_BUCKET,
        region: env.STORAGE_S3_REGION,
        accessKey: env.STORAGE_S3_ACCESS_KEY,
        secretKey: env.STORAGE_S3_SECRET_KEY,
        endpoint: env.STORAGE_S3_ENDPOINT,
        publicUrl: env.STORAGE_S3_PUBLIC_URL,
      },
    },
    mail: {
      host: env.MAIL_HOST,
      port: env.MAIL_PORT ? parseInt(env.MAIL_PORT, 10) : undefined,
      user: env.MAIL_USER,
      pass: env.MAIL_PASS,
      from: env.MAIL_FROM,
    },
    logLevel: env.LOG_LEVEL ?? 'info',
    // Number of trusted proxy hops (e.g. "1" behind nginx). Unset = trust none.
    trustProxy: env.TRUST_PROXY,
  };
});

export default appConfig;
export type AppConfig = ReturnType<typeof appConfig> extends () => infer R ? R : never;
