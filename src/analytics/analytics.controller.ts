import {
  Body,
  Controller,
  Get,
  HttpCode,
  Ip,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { AnalyticsEventType } from '@prisma/client';
import { AnalyticsService } from './analytics.service';
import { TrackEventDto } from './dto/track-event.dto';
import { Public } from '../common/decorators/public.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { IsEnum, IsOptional } from 'class-validator';
import { PaginationDto } from '../common/dto/pagination.dto';

export class EventQueryDto extends PaginationDto {
  @IsOptional()
  @IsEnum(AnalyticsEventType)
  type?: AnalyticsEventType;
}

@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Post('events')
  @Public()
  @HttpCode(202)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  track(@Body() dto: TrackEventDto, @Ip() ip: string, @Req() req: Request) {
    const userAgent = req.headers['user-agent'];
    return this.analytics.recordEvent(
      dto,
      typeof userAgent === 'string' ? userAgent.slice(0, 500) : undefined,
      ip,
    );
  }
}

@Controller('admin/analytics')
@UseGuards(RolesGuard)
@Roles('OWNER', 'ADMIN')
export class AdminAnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('dashboard')
  dashboard() {
    return this.analytics.dashboard();
  }

  @Get('events')
  events(@Query() query: EventQueryDto) {
    return this.analytics.listEvents(query);
  }
}
