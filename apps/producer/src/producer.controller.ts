import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ProducerService } from './producer.service';

class SendEventDto {
  id?: string;
  type!: string;
  payload?: Record<string, unknown>;
}

@ApiTags('events')
@Controller()
export class ProducerController {
  constructor(private readonly producer: ProducerService) {}

  @Post('/events')
  @HttpCode(202)
  @ApiOperation({ summary: 'Publish event to RabbitMQ' })
  @ApiBody({ type: SendEventDto })
  @ApiResponse({ status: 202 })
  async send(@Body() dto: SendEventDto) {
    const result = await this.producer.publish(dto);
    return result;
  }
}

