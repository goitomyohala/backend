import { Injectable, NotFoundException } from '@nestjs/common';
import { ContentStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { PaginationDto, paginate, paginationParams } from '../common/dto/pagination.dto';

@Injectable()
export class TeamService {
  constructor(private readonly prisma: PrismaService) {}

  async findAllPublic(query: PaginationDto) {
    const where = {
      status: ContentStatus.PUBLISHED,
      deletedAt: null,
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.teamMember.findMany({
        where,
        orderBy: { order: 'asc' },
        ...paginationParams(query),
      }),
      this.prisma.teamMember.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  // ── Admin ──

  async findAllAdmin(query: PaginationDto & { status?: ContentStatus }) {
    const where = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.search ? { name: { contains: query.search, mode: 'insensitive' as const } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.teamMember.findMany({
        where,
        orderBy: { order: 'asc' },
        ...paginationParams(query),
      }),
      this.prisma.teamMember.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async create(dto: TeamInput, actorId?: string) {
    return this.prisma.teamMember.create({
      data: { ...dto, status: ContentStatus.DRAFT, createdById: actorId, updatedById: actorId },
    });
  }

  async update(id: string, dto: Partial<TeamInput> & { status?: ContentStatus }, actorId?: string) {
    await this.findOrThrow(id);
    const { status, ...rest } = dto;
    return this.prisma.teamMember.update({
      where: { id },
      data: { ...rest, updatedById: actorId, ...(status ? { status } : {}) },
    });
  }

  async remove(id: string) {
    await this.findOrThrow(id);
    return this.prisma.teamMember.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  private async findOrThrow(id: string) {
    const row = await this.prisma.teamMember.findFirst({ where: { id, deletedAt: null } });
    if (!row) throw new NotFoundException('Team member not found');
    return row;
  }
}

export interface TeamInput {
  name: string;
  role: string;
  bio?: string;
  photoUrl?: string;
  email?: string;
  phone?: string;
  linkedinUrl?: string;
  twitterUrl?: string;
  order?: number;
}
