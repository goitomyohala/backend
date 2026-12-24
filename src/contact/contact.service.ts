import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InquiryStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { MailService } from '../mail/mail.service';
import { CreateInquiryDto } from './dto/create-inquiry.dto';
import { PaginationDto, paginate, paginationParams } from '../common/dto/pagination.dto';
import { generateReferenceNumber } from '../common/utils/reference';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';

export class InquiryQueryDto extends PaginationDto {
  @IsOptional()
  @IsEnum(InquiryStatus)
  status?: InquiryStatus;

  /** When true, only return inquiries whose follow-up is due. */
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

@Injectable()
export class ContactService {
  private readonly logger = new Logger(ContactService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  async createInquiry(dto: CreateInquiryDto, _ip?: string) {
    // Honeypot: silently accept and discard bot submissions.
    if (dto.website?.trim()) {
      this.logger.debug('Discarded honeypot inquiry submission');
      return { referenceNumber: generateReferenceNumber('INQ'), received: true };
    }

    const referenceNumber = generateReferenceNumber('INQ');
    const inquiry = await this.prisma.contactInquiry.create({
      data: {
        referenceNumber,
        name: dto.name,
        email: dto.email.toLowerCase(),
        phone: dto.phone,
        company: dto.company,
        subject: dto.subject,
        message: dto.message,
        source: dto.source,
        statusHistory: [
          { status: InquiryStatus.NEW, at: new Date().toISOString(), by: null },
        ] satisfies StatusHistoryEntry[],
      },
    });

    void this.notifyAdmins(inquiry).catch((err) =>
      this.logger.warn(`Admin notification failed: ${err}`),
    );
    void this.mail
      .sendInquiryConfirmation({
        name: inquiry.name,
        email: inquiry.email,
        referenceNumber: inquiry.referenceNumber,
        subject: inquiry.subject,
      })
      .catch((err) => this.logger.warn(`Confirmation email failed: ${err}`));

    // Public response is intentionally minimal — never expose the record.
    return { referenceNumber: inquiry.referenceNumber, received: true };
  }

  private async notifyAdmins(inquiry: {
    referenceNumber: string;
    name: string;
    email: string;
    phone: string | null;
    company: string | null;
    subject: string | null;
    message: string;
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
      `New inquiry ${inquiry.referenceNumber} — ${inquiry.name}`,
      [
        `Reference: ${inquiry.referenceNumber}`,
        `Name: ${inquiry.name}`,
        `Email: ${inquiry.email}`,
        `Phone: ${inquiry.phone ?? '—'}`,
        `Company: ${inquiry.company ?? '—'}`,
        `Subject: ${inquiry.subject ?? '—'}`,
        '',
        inquiry.message.slice(0, 2000),
      ].join('\n'),
    );
  }

  // ── Admin ──

  async findAllAdmin(query: InquiryQueryDto) {
    const where: Prisma.ContactInquiryWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.followUpDue
        ? { nextFollowUpAt: { not: null, lte: new Date() } }
        : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' as const } },
              { email: { contains: query.search, mode: 'insensitive' as const } },
              { company: { contains: query.search, mode: 'insensitive' as const } },
              { referenceNumber: { contains: query.search, mode: 'insensitive' as const } },
              { subject: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.contactInquiry.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: { assignedTo: { select: { id: true, name: true, email: true } } },
        ...paginationParams(query),
      }),
      this.prisma.contactInquiry.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async findOneAdmin(id: string) {
    const row = await this.prisma.contactInquiry.findUnique({
      where: { id },
      include: { assignedTo: { select: { id: true, name: true, email: true } } },
    });
    if (!row) throw new NotFoundException('Inquiry not found');
    return row;
  }

  async updateAdmin(
    id: string,
    dto: {
      status?: InquiryStatus;
      notes?: string;
      assignedToId?: string | null;
      followUp?: string;
      nextFollowUpAt?: Date | null;
      markConverted?: boolean;
    },
    actorId?: string,
  ) {
    const existing = await this.findOneAdmin(id);
    const { followUp, markConverted, ...rest } = dto;

    const followUps = Array.isArray(existing.followUps)
      ? (existing.followUps as { at: string; note: string; by?: string }[])
      : [];
    if (followUp?.trim()) {
      followUps.push({
        at: new Date().toISOString(),
        note: followUp.trim(),
        by: actorId,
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

    return this.prisma.contactInquiry.update({
      where: { id },
      data: {
        ...rest,
        ...(dto.status && dto.status !== existing.status ? { statusHistory } : {}),
        ...(followUp ? { followUps } : {}),
        ...(markConverted !== undefined
          ? { convertedAt: markConverted ? (existing.convertedAt ?? new Date()) : null }
          : {}),
      },
      include: { assignedTo: { select: { id: true, name: true, email: true } } },
    });
  }

  async removeAdmin(id: string) {
    await this.findOneAdmin(id);
    return this.prisma.contactInquiry.delete({ where: { id } });
  }
}
