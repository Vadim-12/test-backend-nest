import * as amqp from 'amqplib';
import type { ChannelModel } from 'amqplib';

export type RetryOptions = {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function computeBackoffMs(attempt: number, baseDelayMs: number, maxDelayMs: number): number {
  const exp = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
  const jitter = Math.floor(Math.random() * Math.min(250, exp));
  return Math.min(maxDelayMs, exp + jitter);
}

export async function connectWithRetry(
  amqpUrl: string,
  retry: RetryOptions,
  logger?: (msg: string) => void,
): Promise<ChannelModel> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= retry.maxAttempts; attempt++) {
    try {
      const conn = await amqp.connect(amqpUrl);
      conn.on('error', (err) => logger?.(`RabbitMQ connection error: ${String(err)}`));
      conn.on('close', () => logger?.('RabbitMQ connection closed'));
      return conn;
    } catch (err) {
      lastError = err;
      const delay = computeBackoffMs(attempt, retry.baseDelayMs, retry.maxDelayMs);
      logger?.(`RabbitMQ connect failed (attempt ${attempt}/${retry.maxAttempts}), retry in ${delay}ms: ${String(err)}`);
      await sleep(delay);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`RabbitMQ connect failed: ${String(lastError)}`);
}

