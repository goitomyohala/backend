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
import { IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { Type } from 'class-transformer';
import { ContentStatus } from '@prisma/client';
import { TestimonialsService, TestimonialInput } from './testimonials.service';
import { PaginationDto } from '../common/dto/pagination.dto';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

class TestimonialDto implements Partial<TestimonialInput> {
  @IsString()
  @MaxLength(120)
  clientName: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  clientCompany?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  clientRole?: string;

  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  quote: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  rating?: number;

  @IsOptional()
  @IsString()
  photoUrl?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  order?: number;
}

class UpdateTestimonialDto extends TestimonialDto {
  @IsOptional()
  declare clientName: string;

  @IsOptional()
  declare quote: string;

  @IsOptional()
  @IsEnum(ContentStatus)
  status?: ContentStatus;
}

class TestimonialAdminQueryDto extends PaginationDto {
  @IsOptional()
  @IsEnum(ContentStatus)
  status?: ContentStatus;
}

@Controller('admin/testimonials')
@UseGuards(RolesGuard)
@Roles('OWNER', 'ADMIN', 'EDITOR')
export class AdminTestimonialsController {
  constructor(private readonly testimonials: TestimonialsService) {}

  @Get()
  findAll(@Query() query: TestimonialAdminQueryDto) {
    return this.testimonials.findAllAdmin(query);
  }

  @Post()
  create(@Body() dto: TestimonialDto, @CurrentUser('id') userId: string) {
    return this.testimonials.create(dto as TestimonialInput, userId);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTestimonialDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.testimonials.update(id, dto as Partial<TestimonialInput> & { status?: ContentStatus }, userId);
  }

  @Post(':id/publish')
  publish(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.testimonials.update(id, { status: ContentStatus.PUBLISHED }, userId);
  }

  @Post(':id/unpublish')
  unpublish(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.testimonials.update(id, { status: ContentStatus.DRAFT }, userId);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.testimonials.remove(id);
  }
}
