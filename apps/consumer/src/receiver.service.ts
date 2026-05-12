import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { RabbitConsumer } from '@app/rabbitmq';
import { parseAppEvent } from '@app/contracts';
import { type ConsumeMessage } from 'amqplib';
import { TelegramNotifierClient } from './telegram-notifier.client';
import { IdempotencyStore } from './stores/idempotency.store';

@Injectable()
export class ReceiverService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReceiverService.name);
  private consumer!: RabbitConsumer;

  constructor(
    private readonly telegram: TelegramNotifierClient,
    private readonly idempotency: IdempotencyStore,
  ) {}

  async onModuleInit() {
    const amqpUrl = process.env.RABBITMQ_URL;
    const exchange = process.env.RABBITMQ_EXCHANGE ?? 'events.exchange';
    const routingKey = process.env.RABBITMQ_ROUTING_KEY ?? 'events.notify';
    const queue = process.env.RABBITMQ_QUEUE ?? 'events.queue';

    if (!amqpUrl) {
      throw new Error('RABBITMQ_URL is required');
    }

    this.consumer = new RabbitConsumer(
      {
        amqpUrl,
        exchange,
        exchangeType: 'topic',
        routingKey,
        queue,
        prefetch: Number(process.env.RABBITMQ_PREFETCH ?? 10),
        retry: { maxAttempts: 20, baseDelayMs: 250, maxDelayMs: 5000 },
        processingRetry: {
          maxRetries: Number(process.env.PROCESSING_MAX_RETRIES ?? 8),
          baseDelayMs: Number(process.env.PROCESSING_BASE_DELAY_MS ?? 1000),
          maxDelayMs: Number(process.env.PROCESSING_MAX_DELAY_MS ?? 60_000),
        },
      },
      (m) => this.logger.log(m),
    );

    await this.consumer.init();
    await this.consumer.consume((msg) => this.handleMessage(msg));
    this.logger.log(`Consuming queue=${queue} routingKey=${routingKey}`);
  }

  async onModuleDestroy() {
    await this.consumer?.close();
  }

  private async handleMessage(msg: ConsumeMessage): Promise<void> {
    const raw = msg.content.toString('utf8');
    const messageId = msg.properties.messageId || msg.properties.headers?.['x-event-id'];
    const eventId = typeof messageId === 'string' && messageId.length > 0 ? messageId : 'unknown';

    if (eventId !== 'unknown' && this.idempotency.has(eventId)) {
      this.logger.warn(`Duplicate event ignored: ${eventId}`);
      return;
    }

    let event: ReturnType<typeof parseAppEvent>;
    try {
      event = parseAppEvent(JSON.parse(raw));
    } catch (err) {
      this.logger.error(`Invalid message (will requeue): ${String(err)} raw=${raw.slice(0, 500)}`);
      throw err;
    }

    await this.telegram.notify({
      eventId: event.id,
      type: event.type,
      occurredAt: event.occurredAt,
      payload: event.payload,
    });

    if (event.id) this.idempotency.mark(event.id);
    this.logger.log(`Processed ok: ${event.id} type=${event.type}`);
  }
}

