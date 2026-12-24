import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });
  const config = app.get(ConfigService);
  const { docsEnabled } = configureApp(app);

  const port = config.get<number>('app.port') ?? 3001;
  await app.listen(port);
  console.log(`API listening on http://localhost:${port}/api/v1`);
  if (docsEnabled) console.log(`Swagger UI: http://localhost:${port}/api/docs`);
}

bootstrap();
