import { Injectable, NotFoundException } from '@nestjs/common';
import type { Express } from 'express';
import { PrismaService } from '../database/prisma.service';
import { StorageService } from '../storage/storage.service';
import { PaginationDto, paginate, paginationParams } from '../common/dto/pagination.dto';
import { IsOptional } from 'class-validator';

export class MediaQueryDto extends PaginationDto {
  @IsOptional()
  folder?: string;
}

@Injectable()
export class MediaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async upload(file: Express.Multer.File, folder: string | undefined, alt: string | undefined, actorId?: string) {
    const safeFolder = folder && /^[a-zA-Z0-9/_-]+$/.test(folder) ? folder : 'uploads';
    const stored = await this.storage.store(file, safeFolder);

    return this.prisma.mediaAsset.create({
      data: {
        filename: file.originalname,
        path: stored.path,
        url: stored.url,
        mimeType: stored.mimeType,
        size: stored.size,
        alt,
        folder: safeFolder,
        uploadedById: actorId,
      },
    });
  }

  async findAll(query: MediaQueryDto) {
    const where = {
      ...(query.folder ? { folder: query.folder } : {}),
      ...(query.search
        ? {
            OR: [
              { filename: { contains: query.search, mode: 'insensitive' as const } },
              { alt: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.mediaAsset.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: { uploadedBy: { select: { id: true, name: true } } },
        ...paginationParams(query),
      }),
      this.prisma.mediaAsset.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async remove(id: string) {
    const asset = await this.prisma.mediaAsset.findUnique({ where: { id } });
    if (!asset) throw new NotFoundException('Media asset not found');
    await this.storage.remove(asset.path);
    return this.prisma.mediaAsset.delete({ where: { id } });
  }
}
