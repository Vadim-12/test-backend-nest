import { type ChannelModel, type ConfirmChannel, type Options } from 'amqplib';
import { connectWithRetry, type RetryOptions } from './rabbit-connection';

export type PublisherConfig = {
  amqpUrl: string;
  exchange: string;
  exchangeType?: 'topic' | 'direct' | 'fanout' | 'headers';
  retry: RetryOptions;
};

export class RabbitPublisher {
  private connection: ChannelModel | null = null;
  private channel: ConfirmChannel | null = null;

  constructor(
    private readonly config: PublisherConfig,
    private readonly logger?: (msg: string) => void,
  ) {}

  async init(): Promise<void> {
    this.connection = await connectWithRetry(this.config.amqpUrl, this.config.retry, this.logger);
    const channel = await this.connection.createConfirmChannel();
    this.channel = channel;
    await channel.assertExchange(this.config.exchange, this.config.exchangeType ?? 'topic', { durable: true });
  }

  async close(): Promise<void> {
    await this.channel?.close().catch(() => undefined);
    await this.connection?.close().catch(() => undefined);
    this.channel = null;
    this.connection = null;
  }

  async publishJson(
    routingKey: string,
    eventId: string,
    body: unknown,
    options?: Options.Publish,
  ): Promise<void> {
    if (!this.channel) {
      throw new Error('RabbitPublisher not initialized');
    }

    const payload = Buffer.from(JSON.stringify(body), 'utf8');

    const ok = this.channel.publish(this.config.exchange, routingKey, payload, {
      contentType: 'application/json',
      contentEncoding: 'utf-8',
      messageId: eventId,
      timestamp: Date.now(),
      persistent: true,
      headers: {
        'x-event-id': eventId,
        ...(options?.headers ?? {}),
      },
      ...options,
    });

    if (!ok) {
      this.logger?.('RabbitMQ publish backpressure (write buffer full)');
    }

    await new Promise<void>((resolve, reject) => {
      this.channel!.waitForConfirms().then(resolve).catch(reject);
    });
  }
}

