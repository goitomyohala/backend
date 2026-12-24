import { Injectable, NotFoundException } from '@nestjs/common';
import { ContentStatus } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PrismaService } from '../database/prisma.service';
import { PaginationDto, paginate, paginationParams } from '../common/dto/pagination.dto';
import { slugify } from '../common/utils/slug';
import { sanitizeRichHtml } from '../common/utils/sanitize';

export class BlogQueryDto extends PaginationDto {
  @IsOptional()
  @IsString()
  category?: string; // category slug
}

const SORTABLE = new Set(['publishedAt', 'createdAt', 'title', 'views']);
const CATEGORY_SELECT = { select: { id: true, name: true, slug: true } } as const;

@Injectable()
export class BlogService {
  constructor(private readonly prisma: PrismaService) {}

  async findAllPublic(query: BlogQueryDto) {
    const where = {
      status: ContentStatus.PUBLISHED,
      deletedAt: null,
      publishedAt: { not: null, lte: new Date() },
      ...(query.category ? { category: { slug: query.category } } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' as const } },
              { excerpt: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const sort = SORTABLE.has(query.sort ?? '') ? query.sort! : 'publishedAt';
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.blogPost.findMany({
        where,
        select: {
          id: true, title: true, slug: true, excerpt: true, coverUrl: true,
          category: CATEGORY_SELECT,
          tags: true, publishedAt: true, readMinutes: true,
          views: true, author: { select: { name: true } },
        },
        orderBy: { [sort]: query.order === 'asc' ? 'asc' : 'desc' },
        ...paginationParams(query),
      }),
      this.prisma.blogPost.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async findBySlugPublic(slug: string) {
    const post = await this.prisma.blogPost.findFirst({
      where: {
        slug,
        status: ContentStatus.PUBLISHED,
        deletedAt: null,
        publishedAt: { not: null, lte: new Date() },
      },
      include: {
        author: { select: { name: true, avatarUrl: true } },
        category: CATEGORY_SELECT,
      },
    });
    if (!post) throw new NotFoundException('Post not found');

    const [seoMeta] = await this.prisma.$transaction([
      this.prisma.seoMeta.findUnique({
        where: { entityType_entityId: { entityType: 'blog_post', entityId: post.id } },
      }),
      this.prisma.blogPost.update({
        where: { id: post.id },
        data: { views: { increment: 1 } },
      }),
    ]);

    return { ...post, views: post.views + 1, seo: seoMeta };
  }

  // ── Admin ──

  async findAllAdmin(query: AdminBlogQueryDto) {
    const where = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' as const } },
              { excerpt: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const sort = SORTABLE.has(query.sort ?? '') ? query.sort! : 'createdAt';
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.blogPost.findMany({
        where,
        select: {
          id: true, title: true, slug: true, excerpt: true, coverUrl: true,
          category: CATEGORY_SELECT,
          tags: true, status: true, publishedAt: true, readMinutes: true,
          views: true, createdAt: true, updatedAt: true,
          author: { select: { id: true, name: true } },
        },
        orderBy: { [sort]: query.order === 'asc' ? 'asc' : 'desc' },
        ...paginationParams(query),
      }),
      this.prisma.blogPost.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async findByIdAdmin(id: string) {
    const post = await this.prisma.blogPost.findFirst({
      where: { id, deletedAt: null },
      include: {
        author: { select: { id: true, name: true, avatarUrl: true } },
        category: CATEGORY_SELECT,
      },
    });
    if (!post) throw new NotFoundException('Post not found');
    return post;
  }

  async create(dto: BlogPostInput, actorId: string) {
    const { status, categoryId, seoTitle, seoDescription, seoImage, ...rest } = dto;
    const post = await this.prisma.blogPost.create({
      data: {
        ...rest,
        body: sanitizeRichHtml(rest.body),
        slug: dto.slug ?? slugify(dto.title),
        categoryId: categoryId ?? null,
        tags: dto.tags ?? [],
        status: status ?? ContentStatus.DRAFT,
        publishedAt:
          status === ContentStatus.PUBLISHED && !dto.publishedAt
            ? new Date()
            : dto.publishedAt
              ? new Date(dto.publishedAt)
              : null,
        authorId: actorId,
        createdById: actorId,
        updatedById: actorId,
      },
    });
    await this.upsertSeo(post.id, { seoTitle, seoDescription, seoImage });
    return post;
  }

  async update(id: string, dto: Partial<BlogPostInput> & { status?: ContentStatus }, actorId: string) {
    const existing = await this.findByIdAdmin(id);
    const { status, publishedAt, seoTitle, seoDescription, seoImage, ...rest } = dto;
    const updated = await this.prisma.blogPost.update({
      where: { id },
      data: {
        ...rest,
        ...(rest.body !== undefined ? { body: sanitizeRichHtml(rest.body) } : {}),
        slug: dto.slug ?? (dto.title ? slugify(dto.title) : undefined),
        categoryId: dto.categoryId === undefined ? undefined : dto.categoryId,
        publishedAt:
          status === ContentStatus.PUBLISHED && !existing.publishedAt
            ? new Date()
            : publishedAt !== undefined
              ? publishedAt
                ? new Date(publishedAt)
                : null
              : undefined,
        updatedById: actorId,
        ...(status ? { status } : {}),
      },
    });
    if (seoTitle !== undefined || seoDescription !== undefined || seoImage !== undefined) {
      await this.upsertSeo(id, { seoTitle, seoDescription, seoImage });
    }
    return updated;
  }

  private async upsertSeo(
    postId: string,
    seo: { seoTitle?: string; seoDescription?: string; seoImage?: string },
  ) {
    const hasAny =
      seo.seoTitle !== undefined || seo.seoDescription !== undefined || seo.seoImage !== undefined;
    if (!hasAny) return;
    await this.prisma.seoMeta.upsert({
      where: { entityType_entityId: { entityType: 'blog_post', entityId: postId } },
      create: {
        entityType: 'blog_post',
        entityId: postId,
        title: seo.seoTitle,
        description: seo.seoDescription,
        ogImage: seo.seoImage,
      },
      update: {
        title: seo.seoTitle,
        description: seo.seoDescription,
        ogImage: seo.seoImage,
      },
    });
  }

  async remove(id: string) {
    await this.findByIdAdmin(id);
    return this.prisma.blogPost.update({
      where: { id },
      data: { deletedAt: new Date(), status: ContentStatus.ARCHIVED },
    });
  }

  // ── Blog categories (admin) ──

  async listCategoriesAdmin() {
    return this.prisma.blogCategory.findMany({
      orderBy: { order: 'asc' },
      include: { _count: { select: { posts: { where: { deletedAt: null } } } } },
    });
  }

  async createCategory(dto: BlogCategoryInput) {
    return this.prisma.blogCategory.create({
      data: {
        name: dto.name,
        slug: dto.slug ?? slugify(dto.name),
        description: dto.description,
        order: dto.order ?? 0,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async updateCategory(id: string, dto: Partial<BlogCategoryInput>) {
    await this.prisma.blogCategory.findUniqueOrThrow({ where: { id } });
    return this.prisma.blogCategory.update({
      where: { id },
      data: {
        ...dto,
        slug: dto.slug ?? (dto.name ? slugify(dto.name) : undefined),
      },
    });
  }

  async removeCategory(id: string) {
    await this.prisma.blogCategory.findUniqueOrThrow({ where: { id } });
    return this.prisma.blogCategory.delete({ where: { id } });
  }
}

export class AdminBlogQueryDto extends PaginationDto {
  @IsOptional()
  @IsEnum(ContentStatus)
  status?: ContentStatus;

  @IsOptional()
  @IsString()
  categoryId?: string;
}

export interface BlogPostInput {
  title: string;
  slug?: string;
  excerpt?: string;
  body: string;
  coverUrl?: string;
  categoryId?: string | null;
  tags?: string[];
  publishedAt?: string;
  readMinutes?: number;
  status?: ContentStatus;
  seoTitle?: string;
  seoDescription?: string;
  seoImage?: string;
}

export interface BlogCategoryInput {
  name: string;
  slug?: string;
  description?: string;
  order?: number;
  isActive?: boolean;
}
