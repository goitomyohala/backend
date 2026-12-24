import { Injectable, NotFoundException } from '@nestjs/common';
import { ContentStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { PaginationDto, paginate, paginationParams } from '../common/dto/pagination.dto';

@Injectable()
export class TestimonialsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAllPublic(query: PaginationDto) {
    const where = {
      status: ContentStatus.PUBLISHED,
      deletedAt: null,
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.testimonial.findMany({
        where,
        orderBy: { order: 'asc' },
        ...paginationParams(query),
      }),
      this.prisma.testimonial.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  // ── Admin ──

  async findAllAdmin(query: PaginationDto & { status?: ContentStatus }) {
    const where = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.search ? { clientName: { contains: query.search, mode: 'insensitive' as const } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.testimonial.findMany({
        where,
        orderBy: { order: 'asc' },
        ...paginationParams(query),
      }),
      this.prisma.testimonial.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async create(dto: TestimonialInput, actorId?: string) {
    return this.prisma.testimonial.create({
      data: { ...dto, status: ContentStatus.DRAFT, createdById: actorId, updatedById: actorId },
    });
  }

  async update(id: string, dto: Partial<TestimonialInput> & { status?: ContentStatus }, actorId?: string) {
    await this.findOrThrow(id);
    const { status, ...rest } = dto;
    return this.prisma.testimonial.update({
      where: { id },
      data: { ...rest, updatedById: actorId, ...(status ? { status } : {}) },
    });
  }

  async remove(id: string) {
    await this.findOrThrow(id);
    return this.prisma.testimonial.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  private async findOrThrow(id: string) {
    const row = await this.prisma.testimonial.findFirst({ where: { id, deletedAt: null } });
    if (!row) throw new NotFoundException('Testimonial not found');
    return row;
  }
}

export interface TestimonialInput {
  clientName: string;
  clientCompany?: string;
  clientRole?: string;
  quote: string;
  rating?: number;
  photoUrl?: string;
  order?: number;
}
