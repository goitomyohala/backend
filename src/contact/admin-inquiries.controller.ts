import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsBoolean, IsDateString, IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { InquiryStatus } from '@prisma/client';
import { ContactService, InquiryQueryDto } from './contact.service';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

class UpdateInquiryDto {
  @IsOptional()
  @IsEnum(InquiryStatus)
  status?: InquiryStatus;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;

  @IsOptional()
  @IsUUID()
  assignedToId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  followUp?: string;

  @IsOptional()
  @IsDateString()
  @Transform(({ value }) => (value ? new Date(value) : null))
  nextFollowUpAt?: Date | null;

  @IsOptional()
  @IsBoolean()
  markConverted?: boolean;
}

@Controller('admin/inquiries')
@UseGuards(RolesGuard)
@Roles('OWNER', 'ADMIN', 'EDITOR')
export class AdminInquiriesController {
  constructor(private readonly contact: ContactService) {}

  @Get()
  findAll(@Query() query: InquiryQueryDto) {
    return this.contact.findAllAdmin(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.contact.findOneAdmin(id);
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateInquiryDto, @CurrentUser('id') userId: string) {
    return this.contact.updateAdmin(id, dto, userId);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.contact.removeAdmin(id);
  }
}
