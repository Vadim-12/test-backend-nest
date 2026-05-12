import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './receiver.module';

async function bootstrap() {
  // Consumer is a background worker; no HTTP server needed.
  await NestFactory.createApplicationContext(AppModule);
}

bootstrap().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});

