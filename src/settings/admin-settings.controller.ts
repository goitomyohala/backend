import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { SettingsService } from './settings.service';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

class UpsertSettingDto {
  @IsObject()
  value: Record<string, unknown>;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  group?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;
}

@Controller('admin/settings')
@UseGuards(RolesGuard)
@Roles('OWNER', 'ADMIN')
export class AdminSettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  list(@Query('group') group?: string) {
    return this.settings.list({ group });
  }

  @Get('group/:group')
  getGroup(@Param('group') group: string) {
    return this.settings.getByGroup(group);
  }

  @Put(':key')
  upsert(
    @Param('key') key: string,
    @Body() dto: UpsertSettingDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.settings.upsert(key, dto.value, dto, userId);
  }

  @Delete(':key')
  @HttpCode(204)
  remove(@Param('key') key: string, @CurrentUser('id') userId: string) {
    return this.settings.remove(key, userId);
  }
}
