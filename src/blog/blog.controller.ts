import { Controller, Get, Param, Query } from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator';
import { BlogService, BlogQueryDto } from './blog.service';

@Controller('blog')
export class BlogController {
  constructor(private readonly blog: BlogService) {}

  @Public()
  @Get()
  findAll(@Query() query: BlogQueryDto) {
    return this.blog.findAllPublic(query);
  }

  @Public()
  @Get(':slug')
  findOne(@Param('slug') slug: string) {
    return this.blog.findBySlugPublic(slug);
  }
}
