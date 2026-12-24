import { Injectable, NotFoundException } from '@nestjs/common';
import { AnnouncementType } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { PaginationDto, paginate, paginationParams } from '../common/dto/pagination.dto';

@Injectable()
export class AnnouncementsService {
  constructor(private readonly prisma: PrismaService) {}

  async findActive(query: PaginationDto & { location?: string }) {
    const now = new Date();
    const where = {
      isActive: true,
      OR: [
        { startsAt: null },
        { startsAt: { lte: now } },
      ],
      AND: [
        {
          OR: [{ endsAt: null }, { endsAt: { gte: now } }],
        },
        ...(query.location
          ? [{ OR: [{ location: query.location }, { location: 'all' }, { location: null }] }]
          : []),
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.announcement.findMany({
        where,
        orderBy: [{ priority: 'desc' }, { order: 'asc' }, { createdAt: 'desc' }],
        ...paginationParams(query),
      }),
      this.prisma.announcement.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  // ── Admin ──

  async findAllAdmin(query: PaginationDto & { isActive?: boolean; type?: AnnouncementType }) {
    const where = {
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.search ? { title: { contains: query.search, mode: 'insensitive' as const } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.announcement.findMany({
        where,
        orderBy: [{ order: 'asc' }, { createdAt: 'desc' }],
        ...paginationParams(query),
      }),
      this.prisma.announcement.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async create(dto: AnnouncementInput, actorId?: string) {
    return this.prisma.announcement.create({
      data: { ...dto, createdById: actorId, updatedById: actorId },
    });
  }

  async update(id: string, dto: Partial<AnnouncementInput>, actorId?: string) {
    await this.findOrThrow(id);
    return this.prisma.announcement.update({
      where: { id },
      data: { ...dto, updatedById: actorId },
    });
  }

  async remove(id: string) {
    await this.findOrThrow(id);
    return this.prisma.announcement.delete({ where: { id } });
  }

  private async findOrThrow(id: string) {
    const row = await this.prisma.announcement.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Announcement not found');
    return row;
  }
}

export interface AnnouncementInput {
  title: string;
  body?: string;
  imageUrl?: string;
  type?: AnnouncementType;
  location?: string;
  priority?: number;
  linkUrl?: string;
  linkLabel?: string;
  startsAt?: string;
  endsAt?: string;
  isActive?: boolean;
  order?: number;
}
