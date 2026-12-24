import { Injectable, NotFoundException } from '@nestjs/common';
import { ContentStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { ServiceQueryDto } from './dto/service-query.dto';
import { ServiceAdminQueryDto, CreateServiceDto, UpdateServiceDto } from './dto/service-admin.dto';
import { paginate, paginationParams } from '../common/dto/pagination.dto';
import { slugify } from '../common/utils/slug';

const SORTABLE = new Set(['order', 'title', 'createdAt']);

@Injectable()
export class ServicesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAllPublic(query: ServiceQueryDto) {
    const where = {
      status: ContentStatus.PUBLISHED,
      deletedAt: null,
      ...(query.category ? { category: { slug: query.category } } : {}),
      ...(query.featured !== undefined ? { isFeatured: query.featured } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' as const } },
              { summary: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const sort = SORTABLE.has(query.sort ?? '') ? query.sort! : 'order';
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.service.findMany({
        where,
        include: { category: { select: { id: true, name: true, slug: true } } },
        orderBy: { [sort]: query.order },
        ...paginationParams(query),
      }),
      this.prisma.service.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async findBySlugPublic(slug: string) {
    const service = await this.prisma.service.findFirst({
      where: { slug, status: ContentStatus.PUBLISHED, deletedAt: null },
      include: { category: { select: { id: true, name: true, slug: true } } },
    });
    if (!service) throw new NotFoundException('Service not found');
    return service;
  }

  // ── Admin ──────────────────────────────────────────────────────────

  async findAllAdmin(query: ServiceAdminQueryDto) {
    const where = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.category ? { category: { slug: query.category } } : {}),
      ...(query.featured !== undefined ? { isFeatured: query.featured } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' as const } },
              { summary: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const sort = SORTABLE.has(query.sort ?? '') ? query.sort! : 'createdAt';
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.service.findMany({
        where,
        include: { category: { select: { id: true, name: true, slug: true } } },
        orderBy: { [sort]: query.order },
        ...paginationParams(query),
      }),
      this.prisma.service.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async create(dto: CreateServiceDto, actorId?: string) {
    const slug = dto.slug ?? slugify(dto.title);
    return this.prisma.service.create({
      data: {
        title: dto.title,
        slug,
        summary: dto.summary,
        description: dto.description,
        icon: dto.icon,
        imageUrl: dto.imageUrl,
        features: dto.features ?? [],
        technologies: dto.technologies ?? [],
        pricingHint: dto.pricingHint,
        categoryId: dto.categoryId ?? null,
        order: dto.order ?? 0,
        isFeatured: dto.isFeatured ?? false,
        status: ContentStatus.DRAFT,
        createdById: actorId,
        updatedById: actorId,
      },
    });
  }

  async update(id: string, dto: UpdateServiceDto, actorId?: string) {
    await this.findByIdOrThrow(id);
    const { status, ...rest } = dto;
    return this.prisma.service.update({
      where: { id },
      data: {
        ...rest,
        slug: rest.slug ?? undefined,
        categoryId: rest.categoryId === undefined ? undefined : rest.categoryId,
        updatedById: actorId,
        ...(status ? { status } : {}),
      },
    });
  }

  async setStatus(id: string, status: ContentStatus, actorId?: string) {
    await this.findByIdOrThrow(id);
    return this.prisma.service.update({
      where: { id },
      data: { status, updatedById: actorId },
    });
  }

  async remove(id: string) {
    await this.findByIdOrThrow(id);
    return this.prisma.service.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
  }

  private async findByIdOrThrow(id: string) {
    const row = await this.prisma.service.findFirst({
      where: { id, deletedAt: null },
    });
    if (!row) throw new NotFoundException('Service not found');
    return row;
  }
}
