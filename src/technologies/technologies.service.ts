import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { PaginationDto, paginate, paginationParams } from '../common/dto/pagination.dto';
import { slugify } from '../common/utils/slug';

@Injectable()
export class TechnologiesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAllActive(query: PaginationDto) {
    const where = { isActive: true };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.technology.findMany({
        where,
        orderBy: [{ category: 'asc' }, { order: 'asc' }],
        ...paginationParams(query),
      }),
      this.prisma.technology.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  // ── Admin ──

  async findAllAdmin(query: PaginationDto & { isActive?: boolean; category?: string }) {
    const where = {
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(query.category ? { category: query.category } : {}),
      ...(query.search ? { name: { contains: query.search, mode: 'insensitive' as const } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.technology.findMany({
        where,
        orderBy: [{ category: 'asc' }, { order: 'asc' }],
        ...paginationParams(query),
      }),
      this.prisma.technology.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async create(dto: TechnologyInput) {
    return this.prisma.technology.create({
      data: {
        name: dto.name,
        slug: dto.slug ?? slugify(dto.name),
        logoUrl: dto.logoUrl,
        category: dto.category,
        order: dto.order ?? 0,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async update(id: string, dto: Partial<TechnologyInput>) {
    await this.findOrThrow(id);
    return this.prisma.technology.update({
      where: { id },
      data: { ...dto, slug: dto.slug ?? (dto.name ? slugify(dto.name) : undefined) },
    });
  }

  async remove(id: string) {
    await this.findOrThrow(id);
    return this.prisma.technology.delete({ where: { id } });
  }

  private async findOrThrow(id: string) {
    const row = await this.prisma.technology.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Technology not found');
    return row;
  }
}

export interface TechnologyInput {
  name: string;
  slug?: string;
  logoUrl?: string;
  category?: string;
  order?: number;
  isActive?: boolean;
}
