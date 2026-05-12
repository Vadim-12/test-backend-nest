import { type Channel, type ChannelModel, type ConsumeMessage } from 'amqplib';
import { connectWithRetry, type RetryOptions } from './rabbit-connection';

export type ProcessingRetryConfig = {
  maxRetries: number;
  baseDelayMs: number;
  maxDelayMs: number;
};

export type ConsumerConfig = {
  amqpUrl: string;
  exchange: string;
  exchangeType?: 'topic' | 'direct' | 'fanout' | 'headers';
  routingKey: string;
  queue: string;
  prefetch?: number;
  retry: RetryOptions;
  processingRetry?: ProcessingRetryConfig;
};

export type ConsumeHandler = (msg: ConsumeMessage) => Promise<void>;

export class RabbitConsumer {
  private connection: ChannelModel | null = null;
  private channel: Channel | null = null;

  constructor(
    private readonly config: ConsumerConfig,
    private readonly logger?: (msg: string) => void,
  ) {}

  async init(): Promise<void> {
    this.connection = await connectWithRetry(this.config.amqpUrl, this.config.retry, this.logger);
    const channel = await this.connection.createChannel();
    this.channel = channel;

    await channel.assertExchange(this.config.exchange, this.config.exchangeType ?? 'topic', { durable: true });
    await channel.assertQueue(this.config.queue, { durable: true });
    await channel.bindQueue(this.config.queue, this.config.exchange, this.config.routingKey);

    if (this.config.processingRetry) {
      const retryExchange = this.retryExchangeName();
      const deadExchange = this.deadExchangeName();

      await channel.assertExchange(retryExchange, 'direct', { durable: true });
      await channel.assertExchange(deadExchange, 'direct', { durable: true });

      await channel.assertQueue(this.retryQueueName(), {
        durable: true,
        arguments: {
          'x-dead-letter-exchange': this.config.exchange,
          'x-dead-letter-routing-key': this.config.routingKey,
        },
      });
      await channel.bindQueue(this.retryQueueName(), retryExchange, this.config.routingKey);

      await channel.assertQueue(this.deadQueueName(), { durable: true });
      await channel.bindQueue(this.deadQueueName(), deadExchange, this.config.routingKey);
    }

    if (this.config.prefetch) {
      channel.prefetch(this.config.prefetch);
    }
  }

  async close(): Promise<void> {
    await this.channel?.close().catch(() => undefined);
    await this.connection?.close().catch(() => undefined);
    this.channel = null;
    this.connection = null;
  }

  async consume(handler: ConsumeHandler): Promise<void> {
    if (!this.channel) {
      throw new Error('RabbitConsumer not initialized');
    }

    await this.channel.consume(
      this.config.queue,
      async (msg) => {
        if (!msg) return;

        try {
          await handler(msg);
          this.channel!.ack(msg);
        } catch (err) {
          await this.onHandlerError(msg, err);
        }
      },
      { noAck: false },
    );
  }

  private retryExchangeName(): string {
    return `${this.config.exchange}.retry`;
  }

  private retryQueueName(): string {
    return `${this.config.queue}.retry`;
  }

  private deadExchangeName(): string {
    return `${this.config.exchange}.dead`;
  }

  private deadQueueName(): string {
    return `${this.config.queue}.dead`;
  }

  private computeDelayMs(attempt: number, baseDelayMs: number, maxDelayMs: number): number {
    const exp = Math.min(maxDelayMs, baseDelayMs * 2 ** Math.max(0, attempt - 1));
    const jitter = Math.floor(Math.random() * Math.min(250, exp));
    return Math.min(maxDelayMs, exp + jitter);
  }

  private async onHandlerError(msg: ConsumeMessage, err: unknown): Promise<void> {
    const channel = this.channel!;
    const pr = this.config.processingRetry;

    if (!pr) {
      this.logger?.(`Handler error, nack requeue=true: ${String(err)}`);
      channel.nack(msg, false, true);
      return;
    }

    const headers = msg.properties.headers ?? {};
    const retryCountRaw = (headers['x-retry-count'] ?? 0) as unknown;
    const retryCount = typeof retryCountRaw === 'number' ? retryCountRaw : Number(retryCountRaw) || 0;
    const nextRetry = retryCount + 1;

    if (nextRetry > pr.maxRetries) {
      this.logger?.(`Handler error, send to dead-letter (retries exhausted): ${String(err)}`);
      channel.publish(this.deadExchangeName(), this.config.routingKey, msg.content, {
        ...msg.properties,
        headers: {
          ...headers,
          'x-retry-count': retryCount,
          'x-error': String(err),
        },
        persistent: true,
      });
      channel.ack(msg);
      return;
    }

    const delay = this.computeDelayMs(nextRetry, pr.baseDelayMs, pr.maxDelayMs);
    this.logger?.(`Handler error, schedule retry ${nextRetry}/${pr.maxRetries} in ${delay}ms: ${String(err)}`);

    channel.publish(this.retryExchangeName(), this.config.routingKey, msg.content, {
      ...msg.properties,
      expiration: String(delay),
      headers: {
        ...headers,
        'x-retry-count': nextRetry,
        'x-last-error': String(err),
      },
      persistent: true,
    });
    channel.ack(msg);
  }
}

