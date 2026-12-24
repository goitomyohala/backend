import { Controller, Get, Param, Query } from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator';
import { ServicesService } from './services.service';
import { ServiceQueryDto } from './dto/service-query.dto';

@Controller('services')
export class ServicesController {
  constructor(private readonly services: ServicesService) {}

  @Public()
  @Get()
  findAll(@Query() query: ServiceQueryDto) {
    return this.services.findAllPublic(query);
  }

  @Public()
  @Get(':slug')
  findOne(@Param('slug') slug: string) {
    return this.services.findBySlugPublic(slug);
  }
}
