import { Injectable, Logger } from '@nestjs/common';

type NotifyRequest = {
  eventId: string;
  type: string;
  occurredAt: string;
  payload: Record<string, unknown>;
};

@Injectable()
export class TelegramNotifierClient {
  private readonly logger = new Logger(TelegramNotifierClient.name);

  async notify(dto: NotifyRequest): Promise<void> {
    const base = process.env.TELEGRAM_NOTIFIER_BASE_URL;
    if (!base) {
      throw new Error('TELEGRAM_NOTIFIER_BASE_URL is required');
    }

    const res = await fetch(`${base.replace(/\/$/, '')}/notify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(dto),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      this.logger.error(`telegram-notifier responded ${res.status}: ${text}`);
      throw new Error(`telegram-notifier failed: ${res.status}`);
    }
  }
}

