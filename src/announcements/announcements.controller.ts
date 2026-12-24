import { Controller, Get, Query } from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator';
import { PaginationDto } from '../common/dto/pagination.dto';
import { AnnouncementsService } from './announcements.service';
import { IsOptional, IsString } from 'class-validator';

class ActiveAnnouncementsQuery extends PaginationDto {
  @IsOptional()
  @IsString()
  location?: string;
}

@Controller('announcements')
export class AnnouncementsController {
  constructor(private readonly announcements: AnnouncementsService) {}

  @Public()
  @Get()
  findActive(@Query() query: ActiveAnnouncementsQuery) {
    return this.announcements.findActive(query);
  }
}
