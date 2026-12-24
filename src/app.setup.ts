import { ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { resolve } from 'path';

/**
 * Applies the full production HTTP configuration (prefix, versioning,
 * security headers, CORS, validation, media static, Swagger).
 * Shared by main.ts (runtime) and e2e tests so tests exercise the same
 * request pipeline as production.
 */
export function configureApp(app: NestExpressApplication) {
  const config = app.get(ConfigService);

  app.setGlobalPrefix('api', { exclude: ['health', 'health/ready'] });
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1',
    prefix: 'v',
  });

  // Trust X-Forwarded-For only when explicitly configured (i.e. behind nginx).
  const trustProxy = config.get<string>('app.trustProxy');
  if (trustProxy) {
    app.set('trust proxy', trustProxy === 'true' ? 1 : trustProxy);
  }

  app.use(helmet());
  app.use(cookieParser());

  app.enableCors({
    origin: config.get<string[]>('app.corsOrigins'),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );

  // Serve locally stored media assets at /media/*
  // Anything under /media/private/* (e.g. client attachments) is never public.
  const storagePath = config.get<string>('app.storage.localPath') ?? './storage';
  app.use('/media', (req, res, next) => {
    if (req.path.startsWith('/private')) {
      res.status(404).end();
      return;
    }
    next();
  });
  app.use('/media', express.static(resolve(process.cwd(), storagePath)));

  const docsEnabled =
    config.get<string>('app.nodeEnv') !== 'production' ||
    process.env.ENABLE_SWAGGER === 'true';
  if (docsEnabled) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('COBEL TECH SOLUTIONS API')
      .setDescription('Corporate portfolio platform REST API')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  return { docsEnabled };
}
