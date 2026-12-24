import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { paginate, paginationParams, PaginationDto } from '../common/dto/pagination.dto';
import { slugify } from '../common/utils/slug';

export interface CategoryInput {
  name: string;
  slug?: string;
  description?: string;
  order?: number;
  isActive?: boolean;
}

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAllPublic() {
    return this.prisma.serviceCategory.findMany({
      where: { isActive: true },
      orderBy: { order: 'asc' },
      include: { _count: { select: { services: { where: { status: 'PUBLISHED', deletedAt: null } } } } },
    });
  }

  async findAllAdmin(query: PaginationDto) {
    const where = query.search
      ? { name: { contains: query.search, mode: 'insensitive' as const } }
      : {};
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.serviceCategory.findMany({
        where,
        orderBy: { order: 'asc' },
        ...paginationParams(query),
      }),
      this.prisma.serviceCategory.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async create(dto: CategoryInput) {
    return this.prisma.serviceCategory.create({
      data: {
        name: dto.name,
        slug: dto.slug ?? slugify(dto.name),
        description: dto.description,
        order: dto.order ?? 0,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async update(id: string, dto: Partial<CategoryInput>) {
    await this.findOrThrow(id);
    return this.prisma.serviceCategory.update({
      where: { id },
      data: {
        ...dto,
        slug: dto.slug ?? (dto.name ? slugify(dto.name) : undefined),
      },
    });
  }

  async remove(id: string) {
    await this.findOrThrow(id);
    return this.prisma.serviceCategory.delete({ where: { id } });
  }

  private async findOrThrow(id: string) {
    const row = await this.prisma.serviceCategory.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Category not found');
    return row;
  }
}
