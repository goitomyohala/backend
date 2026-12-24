import { Injectable } from '@nestjs/common';
import { AnalyticsEventType, ContentStatus, InquiryStatus, QuoteStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { TrackEventDto } from './dto/track-event.dto';
import { PaginationDto, paginate, paginationParams } from '../common/dto/pagination.dto';

const DAY_MS = 24 * 60 * 60 * 1000;

function referrerHost(referrer?: string): string | undefined {
  if (!referrer) return undefined;
  try {
    const url = new URL(referrer);
    return url.hostname || undefined;
  } catch {
    return undefined;
  }
}

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async recordEvent(dto: TrackEventDto, userAgent?: string, ip?: string) {
    const source =
      dto.source ??
      referrerHost(dto.referrer) ??
      (dto.type === AnalyticsEventType.PAGE_VIEW ? 'direct' : undefined);

    await this.prisma.analyticsEvent.create({
      data: {
        type: dto.type,
        path: dto.path.slice(0, 2048),
        entityType: dto.entityType,
        entitySlug: dto.entitySlug?.slice(0, 300),
        label: dto.label?.slice(0, 200),
        source: source?.slice(0, 200),
        medium: dto.medium?.slice(0, 200),
        campaign: dto.campaign?.slice(0, 200),
        userAgent,
        ip,
      },
      select: { id: true },
    });
    return { tracked: true };
  }

  async listEvents(query: PaginationDto & { type?: AnalyticsEventType }) {
    const where = {
      ...(query.type ? { type: query.type } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.analyticsEvent.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        ...paginationParams(query),
      }),
      this.prisma.analyticsEvent.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async dashboard() {
    const [
      inquiriesByStatus,
      quotesByStatus,
      publishedServices,
      publishedProjects,
      publishedPosts,
      teamMembers,
      testimonials,
      mediaCount,
      userCount,
      totalBlogViews,
      recentInquiries,
      recentQuotes,
    ] = await this.prisma.$transaction([
      this.prisma.contactInquiry.groupBy({
        by: ['status'],
        _count: { _all: true },
        orderBy: { status: 'asc' },
      }),
      this.prisma.quoteRequest.groupBy({
        by: ['status'],
        _count: { _all: true },
        orderBy: { status: 'asc' },
      }),
      this.prisma.service.count({ where: { status: ContentStatus.PUBLISHED, deletedAt: null } }),
      this.prisma.project.count({ where: { status: ContentStatus.PUBLISHED, deletedAt: null } }),
      this.prisma.blogPost.count({
        where: { status: ContentStatus.PUBLISHED, deletedAt: null },
      }),
      this.prisma.teamMember.count({ where: { status: ContentStatus.PUBLISHED, deletedAt: null } }),
      this.prisma.testimonial.count({ where: { status: ContentStatus.PUBLISHED, deletedAt: null } }),
      this.prisma.mediaAsset.count(),
      this.prisma.user.count({ where: { deletedAt: null, status: { not: 'DELETED' } } }),
      this.prisma.blogPost.aggregate({ _sum: { views: true } }),
      this.prisma.contactInquiry.findMany({
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { id: true, name: true, email: true, subject: true, status: true, createdAt: true },
      }),
      this.prisma.quoteRequest.findMany({
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { id: true, name: true, company: true, email: true, status: true, createdAt: true },
      }),
    ]);
    const monthly = await this.monthlyCounts(6);
    const traffic = await this.trafficMetrics();

    type StatusCount<S extends string> = { status: S; _count: { _all: number } };
    const inquiries = inquiriesByStatus as StatusCount<InquiryStatus>[];
    const quotes = quotesByStatus as StatusCount<QuoteStatus>[];
    const sum = (rows: StatusCount<string>[]) =>
      rows.reduce((s, r) => s + (r._count?._all ?? 0), 0);
    const byMap = (rows: StatusCount<string>[]) =>
      Object.fromEntries(rows.map((r) => [r.status, r._count?._all ?? 0]));
    const findStatus = (rows: StatusCount<string>[], s: string) =>
      rows.find((r) => r.status === s)?._count?._all ?? 0;

    return {
      inquiries: {
        total: sum(inquiries),
        byStatus: byMap(inquiries),
        new: findStatus(inquiries, 'NEW'),
      },
      quotations: {
        total: sum(quotes),
        byStatus: byMap(quotes),
        new: findStatus(quotes, 'NEW'),
      },
      content: {
        publishedServices,
        publishedProjects,
        publishedPosts,
        teamMembers,
        testimonials,
        mediaAssets: mediaCount,
        blogViews: totalBlogViews._sum.views ?? 0,
      },
      users: userCount,
      recentInquiries,
      recentQuotes,
      monthly,
      traffic,
    };
  }

  private async trafficMetrics() {
    const since30 = new Date(Date.now() - 30 * DAY_MS);
    const since7 = new Date(Date.now() - 7 * DAY_MS);

    const [
      pageViewsTotal,
      pageViews30d,
      pageViews7d,
      ctaClicks30d,
      formSubmits30d,
      quoteRequests30d,
      pageViewRows,
      entityRows,
      pathRows,
      ctaRows,
      sourceRows,
    ] = await this.prisma.$transaction([
      this.prisma.analyticsEvent.count({ where: { type: 'PAGE_VIEW' } }),
      this.prisma.analyticsEvent.count({
        where: { type: 'PAGE_VIEW', createdAt: { gte: since30 } },
      }),
      this.prisma.analyticsEvent.count({
        where: { type: 'PAGE_VIEW', createdAt: { gte: since7 } },
      }),
      this.prisma.analyticsEvent.count({
        where: { type: 'CTA_CLICK', createdAt: { gte: since30 } },
      }),
      this.prisma.analyticsEvent.count({
        where: { type: 'FORM_SUBMIT', createdAt: { gte: since30 } },
      }),
      this.prisma.analyticsEvent.count({
        where: { type: 'QUOTE_REQUEST', createdAt: { gte: since30 } },
      }),
      this.prisma.analyticsEvent.findMany({
        where: { type: 'PAGE_VIEW', createdAt: { gte: since30 } },
        select: { createdAt: true },
      }),
      this.prisma.analyticsEvent.groupBy({
        by: ['entityType', 'entitySlug'],
        where: {
          type: 'PAGE_VIEW',
          entityType: { in: ['service', 'project', 'blog_post'] },
          entitySlug: { not: null },
        },
        _count: { _all: true },
        orderBy: { _count: { entityType: 'desc' } },
      }),
      this.prisma.analyticsEvent.groupBy({
        by: ['path'],
        where: { type: 'PAGE_VIEW' },
        _count: { _all: true },
        orderBy: { _count: { path: 'desc' } },
      }),
      this.prisma.analyticsEvent.groupBy({
        by: ['label'],
        where: { type: 'CTA_CLICK', createdAt: { gte: since30 }, label: { not: null } },
        _count: { _all: true },
        orderBy: { _count: { label: 'desc' } },
      }),
      this.prisma.analyticsEvent.groupBy({
        by: ['source'],
        where: { type: 'PAGE_VIEW', createdAt: { gte: since30 } },
        _count: { _all: true },
        orderBy: { _count: { source: 'desc' } },
      }),
    ]);

    // Daily page-view series for the last 30 days
    const days: { date: string; views: number }[] = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date(Date.now() - i * DAY_MS);
      days.push({ date: d.toISOString().slice(0, 10), views: 0 });
    }
    const dayIndex = new Map(days.map((d, i) => [d.date, i]));
    for (const row of pageViewRows) {
      const key = row.createdAt.toISOString().slice(0, 10);
      const idx = dayIndex.get(key);
      if (idx !== undefined) days[idx].views += 1;
    }

    type Grouped<R> = R & { _count: { _all: number } };
    const count = (r: { _count: unknown }) =>
      (r._count as { _all?: number } | undefined)?._all ?? 0;
    const top = <R extends { _count: unknown }>(rows: R[], n: number) =>
      [...rows].sort((a, b) => count(b) - count(a)).slice(0, n);

    const entityViews = top(
      entityRows as Grouped<{
        entityType: string | null;
        entitySlug: string | null;
      }>[],
      10,
    ).map((r) => ({
      entityType: r.entityType,
      slug: r.entitySlug,
      views: r._count._all,
    }));

    const topPages = top(pathRows as Grouped<{ path: string }>[], 10).map((r) => ({
      path: r.path,
      views: r._count._all,
    }));

    const topCtas = top(ctaRows as Grouped<{ label: string | null }>[], 10).map((r) => ({
      label: r.label,
      clicks: r._count._all,
    }));

    const sources = top(sourceRows as Grouped<{ source: string | null }>[], 10).map((r) => ({
      source: r.source ?? 'direct',
      views: r._count._all,
    }));

    return {
      pageViews: {
        total: pageViewsTotal,
        last7d: pageViews7d,
        last30d: pageViews30d,
        daily: days,
      },
      conversions: {
        ctaClicks30d,
        formSubmits30d,
        quoteRequests30d,
      },
      topEntities: entityViews,
      topPages,
      topCtas,
      trafficSources: sources,
    };
  }

  private async monthlyCounts(months: number) {
    const since = new Date();
    since.setMonth(since.getMonth() - (months - 1));
    since.setDate(1);
    since.setHours(0, 0, 0, 0);

    const [inquiries, quotes] = await this.prisma.$transaction([
      this.prisma.contactInquiry.findMany({
        where: { createdAt: { gte: since } },
        select: { createdAt: true },
      }),
      this.prisma.quoteRequest.findMany({
        where: { createdAt: { gte: since } },
        select: { createdAt: true },
      }),
    ]);

    const buckets: { month: string; inquiries: number; quotations: number }[] = [];
    for (let i = months - 1; i >= 0; i--) {
      const d = new Date();
      d.setMonth(d.getMonth() - i);
      buckets.push({
        month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        inquiries: 0,
        quotations: 0,
      });
    }
    const key = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    for (const row of inquiries) {
      const b = buckets.find((x) => x.month === key(row.createdAt));
      if (b) b.inquiries += 1;
    }
    for (const row of quotes) {
      const b = buckets.find((x) => x.month === key(row.createdAt));
      if (b) b.quotations += 1;
    }
    return buckets;
  }
}
