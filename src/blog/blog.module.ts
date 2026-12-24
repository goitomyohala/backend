import { Module } from '@nestjs/common';
import {
  AdminBlogCategoriesController,
  AdminBlogController,
} from './admin-blog.controller';
import { BlogController } from './blog.controller';
import { BlogService } from './blog.service';

@Module({
  controllers: [BlogController, AdminBlogController, AdminBlogCategoriesController],
  providers: [BlogService],
})
export class BlogModule {}
