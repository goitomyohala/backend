import { Injectable, NotFoundException } from '@nestjs/common';
import { ContentStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { PaginationDto, paginate, paginationParams } from '../common/dto/pagination.dto';
import { slugify } from '../common/utils/slug';

const SORTABLE = new Set(['order', 'title', 'createdAt']);

@Injectable()
export class ProjectsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAllPublic(query: PaginationDto & { featured?: boolean }) {
    const where = {
      status: ContentStatus.PUBLISHED,
      deletedAt: null,
      ...(query.featured !== undefined ? { featured: query.featured } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' as const } },
              { client: { contains: query.search, mode: 'insensitive' as const } },
              { summary: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const sort = SORTABLE.has(query.sort ?? '') ? query.sort! : 'order';
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.project.findMany({
        where,
        include: {
          technologies: { include: { technology: true } },
        },
        orderBy: { [sort]: query.order },
        ...paginationParams(query),
      }),
      this.prisma.project.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async findBySlugPublic(slug: string) {
    const project = await this.prisma.project.findFirst({
      where: { slug, status: ContentStatus.PUBLISHED, deletedAt: null },
      include: {
        technologies: { include: { technology: true } },
      },
    });
    if (!project) throw new NotFoundException('Project not found');
    return project;
  }

  // ── Admin ──────────────────────────────────────────────────────────

  async findAllAdmin(query: PaginationDto & { status?: ContentStatus; featured?: boolean }) {
    const where = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.featured !== undefined ? { featured: query.featured } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' as const } },
              { client: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const sort = SORTABLE.has(query.sort ?? '') ? query.sort! : 'createdAt';
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.project.findMany({
        where,
        include: {
          technologies: { include: { technology: true } },
          images: { orderBy: { order: 'asc' } },
        },
        orderBy: { [sort]: query.order },
        ...paginationParams(query),
      }),
      this.prisma.project.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async create(dto: ProjectInput, actorId?: string) {
    const { technologyIds, images, ...data } = dto;
    return this.prisma.project.create({
      data: {
        ...data,
        slug: data.slug ?? slugify(data.title),
        gallery: images?.map((i) => i.url) ?? [],
        status: ContentStatus.DRAFT,
        createdById: actorId,
        updatedById: actorId,
        technologies: technologyIds?.length
          ? { create: technologyIds.map((technologyId) => ({ technologyId })) }
          : undefined,
        images: images?.length
          ? { create: images.map((img, i) => ({ url: img.url, alt: img.alt, order: img.order ?? i })) }
          : undefined,
      },
      include: { technologies: { include: { technology: true } }, images: true },
    });
  }

  async update(id: string, dto: Partial<ProjectInput> & { status?: ContentStatus }, actorId?: string) {
    await this.findOrThrow(id);
    const { technologyIds, images, status, ...data } = dto;

    return this.prisma.$transaction(async (tx) => {
      if (technologyIds !== undefined) {
        await tx.projectTechnology.deleteMany({ where: { projectId: id } });
        if (technologyIds.length) {
          await tx.projectTechnology.createMany({
            data: technologyIds.map((technologyId) => ({ projectId: id, technologyId })),
          });
        }
      }
      if (images !== undefined) {
        await tx.projectImage.deleteMany({ where: { projectId: id } });
        if (images.length) {
          await tx.projectImage.createMany({
            data: images.map((img, i) => ({ projectId: id, url: img.url, alt: img.alt, order: img.order ?? i })),
          });
        }
      }
      return tx.project.update({
        where: { id },
        data: {
          ...data,
          updatedById: actorId,
          ...(status ? { status } : {}),
        },
        include: { technologies: { include: { technology: true } }, images: true },
      });
    });
  }

  async setStatus(id: string, status: ContentStatus, actorId?: string) {
    await this.findOrThrow(id);
    return this.prisma.project.update({
      where: { id },
      data: { status, updatedById: actorId },
    });
  }

  async remove(id: string) {
    await this.findOrThrow(id);
    return this.prisma.project.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
  }

  private async findOrThrow(id: string) {
    const row = await this.prisma.project.findFirst({ where: { id, deletedAt: null } });
    if (!row) throw new NotFoundException('Project not found');
    return row;
  }
}

export interface ProjectInput {
  title: string;
  slug?: string;
  client?: string;
  category?: string;
  summary?: string;
  description?: string;
  caseStudy?: string;
  coverUrl?: string;
  liveUrl?: string;
  repoUrl?: string;
  startDate?: string;
  endDate?: string;
  featured?: boolean;
  order?: number;
  technologyIds?: string[];
  images?: { url: string; alt?: string; order?: number }[];
}
