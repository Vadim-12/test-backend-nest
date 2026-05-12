import { Module } from '@nestjs/common';
import { ReceiverService } from './receiver.service';
import { TelegramNotifierClient } from './telegram-notifier.client';
import { IdempotencyStore } from './stores/idempotency.store';

@Module({
  providers: [ReceiverService, TelegramNotifierClient, IdempotencyStore],
})
export class AppModule {}

