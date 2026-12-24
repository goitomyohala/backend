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
import { IsBoolean, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { TechnologiesService, TechnologyInput } from './technologies.service';
import { PaginationDto } from '../common/dto/pagination.dto';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';

class TechnologyDto implements Partial<TechnologyInput> {
  @IsString()
  @MaxLength(80)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  slug?: string;

  @IsOptional()
  @IsString()
  logoUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  order?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

class UpdateTechnologyDto extends TechnologyDto {
  @IsOptional()
  declare name: string;
}

@Controller('admin/technologies')
@UseGuards(RolesGuard)
@Roles('OWNER', 'ADMIN', 'EDITOR')
export class AdminTechnologiesController {
  constructor(private readonly technologies: TechnologiesService) {}

  @Get()
  findAll(@Query() query: PaginationDto) {
    return this.technologies.findAllAdmin(query);
  }

  @Post()
  create(@Body() dto: TechnologyDto) {
    return this.technologies.create(dto as TechnologyInput);
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTechnologyDto) {
    return this.technologies.update(id, dto as Partial<TechnologyInput>);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.technologies.remove(id);
  }
}
