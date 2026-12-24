import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ContentStatus } from '@prisma/client';
import { ServicesService } from './services.service';
import { ServiceAdminQueryDto, CreateServiceDto, UpdateServiceDto } from './dto/service-admin.dto';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

const CONTENT_MANAGERS = ['OWNER', 'ADMIN', 'EDITOR'];

@Controller('admin/services')
@UseGuards(RolesGuard)
@Roles(...CONTENT_MANAGERS)
export class AdminServicesController {
  constructor(private readonly services: ServicesService) {}

  @Get()
  findAll(@Query() query: ServiceAdminQueryDto) {
    return this.services.findAllAdmin(query);
  }

  @Post()
  create(@Body() dto: CreateServiceDto, @CurrentUser('id') userId: string) {
    return this.services.create(dto, userId);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateServiceDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.services.update(id, dto, userId);
  }

  @Post(':id/publish')
  publish(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.services.setStatus(id, ContentStatus.PUBLISHED, userId);
  }

  @Post(':id/unpublish')
  unpublish(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.services.setStatus(id, ContentStatus.DRAFT, userId);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.services.remove(id);
  }
}
