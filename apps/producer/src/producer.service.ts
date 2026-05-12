import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { RabbitPublisher } from '@app/rabbitmq';
import { parseAppEvent } from '@app/contracts';
import { randomUUID } from 'crypto';

type PublishInput = {
  id?: string;
  type: string;
  payload?: Record<string, unknown>;
};

@Injectable()
export class ProducerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ProducerService.name);
  private publisher!: RabbitPublisher;

  async onModuleInit() {
    const amqpUrl = process.env.RABBITMQ_URL;
    const exchange = process.env.RABBITMQ_EXCHANGE ?? 'events.exchange';

    if (!amqpUrl) {
      throw new Error('RABBITMQ_URL is required');
    }

    this.publisher = new RabbitPublisher(
      {
        amqpUrl,
        exchange,
        exchangeType: 'topic',
        retry: { maxAttempts: 20, baseDelayMs: 250, maxDelayMs: 5000 },
      },
      (m) => this.logger.log(m),
    );
    await this.publisher.init();
  }

  async onModuleDestroy() {
    await this.publisher?.close();
  }

  async publish(input: PublishInput) {
    const id = input.id ?? randomUUID();
    const event = parseAppEvent({
      id,
      type: input.type,
      occurredAt: new Date().toISOString(),
      payload: input.payload ?? {},
    });

    const routingKey = process.env.RABBITMQ_ROUTING_KEY ?? 'events.notify';

    await this.publisher.publishJson(routingKey, event.id, event);

    return { ok: true, eventId: event.id };
  }
}

