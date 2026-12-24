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
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ContentStatus } from '@prisma/client';
import {
  AdminBlogQueryDto,
  BlogCategoryInput,
  BlogPostInput,
  BlogService,
} from './blog.service';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

class BlogPostDto implements Partial<BlogPostInput> {
  @IsString()
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  excerpt?: string;

  @IsString()
  @MinLength(1)
  body: string;

  @IsOptional()
  @IsString()
  coverUrl?: string;

  @IsOptional()
  @IsUUID()
  categoryId?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  readMinutes?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  seoTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  seoDescription?: string;

  @IsOptional()
  @IsString()
  seoImage?: string;

  @IsOptional()
  @IsEnum(ContentStatus)
  status?: ContentStatus;

  @IsOptional()
  @IsDateString()
  publishedAt?: string;
}

class UpdateBlogPostDto extends BlogPostDto {
  @IsOptional()
  declare title: string;

  @IsOptional()
  declare body: string;
}

class BlogCategoryDto implements Partial<BlogCategoryInput> {
  @IsString()
  @MaxLength(120)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(140)
  slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  order?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

class UpdateBlogCategoryDto extends BlogCategoryDto {
  @IsOptional()
  declare name: string;
}

@Controller('admin/blog')
@UseGuards(RolesGuard)
@Roles('OWNER', 'ADMIN', 'EDITOR')
export class AdminBlogController {
  constructor(private readonly blog: BlogService) {}

  @Get()
  findAll(@Query() query: AdminBlogQueryDto) {
    return this.blog.findAllAdmin(query);
  }

  @Get('categories')
  listCategories() {
    return this.blog.listCategoriesAdmin();
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.blog.findByIdAdmin(id);
  }

  @Post()
  create(@Body() dto: BlogPostDto, @CurrentUser('id') userId: string) {
    return this.blog.create(dto as BlogPostInput, userId);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBlogPostDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.blog.update(id, dto as Partial<BlogPostInput> & { status?: ContentStatus }, userId);
  }

  @Post(':id/publish')
  publish(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.blog.update(id, { status: ContentStatus.PUBLISHED }, userId);
  }

  @Post(':id/unpublish')
  unpublish(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.blog.update(id, { status: ContentStatus.DRAFT }, userId);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.blog.remove(id);
  }
}

@Controller('admin/blog-categories')
@UseGuards(RolesGuard)
@Roles('OWNER', 'ADMIN', 'EDITOR')
export class AdminBlogCategoriesController {
  constructor(private readonly blog: BlogService) {}

  @Get()
  findAll() {
    return this.blog.listCategoriesAdmin();
  }

  @Post()
  create(@Body() dto: BlogCategoryDto) {
    return this.blog.createCategory(dto as BlogCategoryInput);
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBlogCategoryDto) {
    return this.blog.updateCategory(id, dto as Partial<BlogCategoryInput>);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.blog.removeCategory(id);
  }
}
