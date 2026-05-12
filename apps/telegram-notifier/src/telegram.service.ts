import { Injectable, Logger } from '@nestjs/common';

type NotifyDto = {
  eventId: string;
  type: string;
  occurredAt: string;
  payload?: Record<string, unknown>;
};

@Injectable()
export class TelegramService {
  private readonly logger = new Logger(TelegramService.name);

  async sendNotification(dto: NotifyDto): Promise<void> {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_DEFAULT_CHAT_ID;

    if (!token) throw new Error('TELEGRAM_BOT_TOKEN is required');
    if (!chatId) throw new Error('TELEGRAM_DEFAULT_CHAT_ID is required');

    const text = this.formatMessage(dto);

    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      this.logger.error(`Telegram API error ${res.status}: ${body}`);
      throw new Error(`Telegram API error: ${res.status}`);
    }
  }

  private formatMessage(dto: NotifyDto): string {
    const payload = dto.payload ?? {};
    const prettyPayload = JSON.stringify(payload, null, 2);

    // Telegram HTML parse_mode supports limited tags.
    return (
      `<b>Event</b>\n` +
      `<b>id:</b> <code>${this.escapeHtml(dto.eventId)}</code>\n` +
      `<b>type:</b> <code>${this.escapeHtml(dto.type)}</code>\n` +
      `<b>at:</b> <code>${this.escapeHtml(dto.occurredAt)}</code>\n\n` +
      `<b>payload</b>\n<pre>${this.escapeHtml(prettyPayload)}</pre>`
    );
  }

  private escapeHtml(input: string): string {
    return input
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;');
  }
}

