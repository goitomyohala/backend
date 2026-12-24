import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QuoteStatus, Prisma } from '@prisma/client';
import type { Response } from 'express';
import type { Express } from 'express';
import { PrismaService } from '../database/prisma.service';
import { MailService } from '../mail/mail.service';
import { StorageService } from '../storage/storage.service';
import { CreateQuoteRequestDto } from './dto/create-quote-request.dto';
import { PaginationDto, paginate, paginationParams } from '../common/dto/pagination.dto';
import { generateReferenceNumber } from '../common/utils/reference';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';

export class QuoteQueryDto extends PaginationDto {
  @IsOptional()
  @IsEnum(QuoteStatus)
  status?: QuoteStatus;

  /** When true, only return requests whose follow-up is due. */
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true || value === '1')
  @IsBoolean()
  followUpDue?: boolean;
}

interface StatusHistoryEntry {
  status: string;
  at: string;
  by?: string | null;
}

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

@Injectable()
export class QuotationsService {
  private readonly logger = new Logger(QuotationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly storage: StorageService,
    private readonly config: ConfigService,
  ) {}

  async createQuoteRequest(dto: CreateQuoteRequestDto, file?: Express.Multer.File) {
    // Honeypot: silently accept and discard bot submissions.
    if (dto.website?.trim()) {
      this.logger.debug('Discarded honeypot quote request');
      return { referenceNumber: generateReferenceNumber('QTE'), received: true };
    }

    if (dto.serviceId) {
      const service = await this.prisma.service.findUnique({
        where: { id: dto.serviceId },
      });
      if (!service) throw new NotFoundException('Service not found');
    }

    let attachment:
      | { path: string; name: string; mime: string; size: number }
      | undefined;
    if (file) {
      if (file.size > MAX_ATTACHMENT_BYTES) {
        throw new BadRequestException('Attachment exceeds the 10 MB limit');
      }
      const stored = await this.storage.store(file, 'private/inquiries');
      attachment = {
        path: stored.path,
        name: file.originalname,
        mime: file.mimetype,
        size: file.size,
      };
    }

    const referenceNumber = generateReferenceNumber('QTE');
    const quote = await this.prisma.quoteRequest.create({
      data: {
        referenceNumber,
        name: dto.name,
        company: dto.company,
        email: dto.email.toLowerCase(),
        phone: dto.phone,
        serviceId: dto.serviceId,
        projectTitle: dto.projectTitle,
        budgetRange: dto.budgetRange,
        timeline: dto.timeline,
        message: dto.message,
        attachmentPath: attachment?.path,
        attachmentName: attachment?.name,
        attachmentMime: attachment?.mime,
        attachmentSize: attachment?.size,
        statusHistory: [
          { status: QuoteStatus.NEW, at: new Date().toISOString(), by: null },
        ] satisfies StatusHistoryEntry[],
      },
    });

    void this.notifyAdmins(quote).catch((err) =>
      this.logger.warn(`Admin notification failed: ${err}`),
    );
    void this.mail
      .sendQuoteConfirmation({
        name: quote.name,
        email: quote.email,
        referenceNumber: quote.referenceNumber,
        projectTitle: quote.projectTitle,
      })
      .catch((err) => this.logger.warn(`Confirmation email failed: ${err}`));

    // Public response is intentionally minimal — never expose the record.
    return { referenceNumber: quote.referenceNumber, received: true };
  }

  private async notifyAdmins(quote: {
    referenceNumber: string;
    name: string;
    email: string;
    phone: string | null;
    company: string | null;
    projectTitle: string;
    budgetRange: string | null;
    timeline: string | null;
    message: string;
    attachmentName: string | null;
  }) {
    const configured = this.config.get<string>('ADMIN_NOTIFICATION_EMAIL');
    const company = await this.prisma.companyProfile.findFirst({
      orderBy: { updatedAt: 'desc' },
      select: { email: true },
    });
    const to = configured ?? company?.email;
    if (!to) return;

    await this.mail.sendAdminAlert(
      to,
      `New quote request ${quote.referenceNumber} — ${quote.projectTitle}`,
      [
        `Reference: ${quote.referenceNumber}`,
        `Project: ${quote.projectTitle}`,
        `Name: ${quote.name}`,
        `Email: ${quote.email}`,
        `Phone: ${quote.phone ?? '—'}`,
        `Company: ${quote.company ?? '—'}`,
        `Budget: ${quote.budgetRange ?? '—'}`,
        `Timeline: ${quote.timeline ?? '—'}`,
        `Attachment: ${quote.attachmentName ?? 'none'}`,
        '',
        quote.message.slice(0, 2000),
      ].join('\n'),
    );
  }

  // ── Admin ──

  async findAllAdmin(query: QuoteQueryDto) {
    const where: Prisma.QuoteRequestWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.followUpDue
        ? { nextFollowUpAt: { not: null, lte: new Date() } }
        : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' as const } },
              { company: { contains: query.search, mode: 'insensitive' as const } },
              { email: { contains: query.search, mode: 'insensitive' as const } },
              { projectTitle: { contains: query.search, mode: 'insensitive' as const } },
              { referenceNumber: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.quoteRequest.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: {
          service: { select: { id: true, title: true, slug: true } },
          assignedTo: { select: { id: true, name: true, email: true } },
        },
        ...paginationParams(query),
      }),
      this.prisma.quoteRequest.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async findOneAdmin(id: string) {
    const row = await this.prisma.quoteRequest.findUnique({
      where: { id },
      include: {
        service: { select: { id: true, title: true, slug: true } },
        assignedTo: { select: { id: true, name: true, email: true } },
      },
    });
    if (!row) throw new NotFoundException('Quote request not found');
    return row;
  }

  async updateAdmin(
    id: string,
    dto: {
      status?: QuoteStatus;
      adminNotes?: string;
      assignedToId?: string | null;
      followUp?: string;
      nextFollowUpAt?: Date | null;
    },
    actorId?: string,
  ) {
    const existing = await this.findOneAdmin(id);
    const { followUp, ...rest } = dto;

    const followUps = Array.isArray(existing.followUps)
      ? ([...(existing.followUps as unknown[])] as Prisma.InputJsonValue[])
      : [];
    if (followUp?.trim()) {
      followUps.push({
        at: new Date().toISOString(),
        note: followUp.trim(),
        by: actorId ?? null,
      });
    }

    const statusHistory = Array.isArray(existing.statusHistory)
      ? ([...(existing.statusHistory as unknown as StatusHistoryEntry[])] as unknown as Prisma.InputJsonValue[])
      : [];
    if (dto.status && dto.status !== existing.status) {
      statusHistory.push({
        status: dto.status,
        at: new Date().toISOString(),
        by: actorId ?? null,
      });
    }

    return this.prisma.quoteRequest.update({
      where: { id },
      data: {
        ...rest,
        ...(dto.status && dto.status !== existing.status ? { statusHistory } : {}),
        ...(followUp ? { followUps } : {}),
      },
      include: {
        service: { select: { id: true, title: true, slug: true } },
        assignedTo: { select: { id: true, name: true, email: true } },
      },
    });
  }

  async removeAdmin(id: string) {
    const existing = await this.findOneAdmin(id);
    if (existing.attachmentPath) {
      await this.storage.remove(existing.attachmentPath).catch(() => undefined);
    }
    return this.prisma.quoteRequest.delete({ where: { id } });
  }

  /** Streams a quote-request attachment to an authenticated admin. */
  async streamAttachment(id: string, res: Response) {
    const quote = await this.prisma.quoteRequest.findUnique({ where: { id } });
    if (!quote) throw new NotFoundException('Quote request not found');
    if (!quote.attachmentPath || !quote.attachmentName) {
      throw new NotFoundException('No attachment on this request');
    }

    res.setHeader('Content-Type', quote.attachmentMime ?? 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${quote.attachmentName.replace(/"/g, '')}"`,
    );
    try {
      const stream = await this.storage.openReadStream(quote.attachmentPath);
      return stream.pipe(res);
    } catch {
      throw new NotFoundException('Attachment file not found');
    }
  }
}
