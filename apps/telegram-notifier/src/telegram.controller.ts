import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { TelegramService } from './telegram.service';

class NotifyDto {
  eventId!: string;
  type!: string;
  occurredAt!: string;
  payload?: Record<string, unknown>;
}

@ApiTags('notify')
@Controller()
export class TelegramController {
  constructor(private readonly telegram: TelegramService) {}

  @Post('/notify')
  @HttpCode(202)
  @ApiOperation({ summary: 'Send a Telegram notification for an event' })
  @ApiBody({ type: NotifyDto })
  @ApiResponse({ status: 202 })
  async notify(@Body() dto: NotifyDto) {
    await this.telegram.sendNotification(dto);
    return { ok: true };
  }
}

