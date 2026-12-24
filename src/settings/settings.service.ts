import { Injectable, NotFoundException } from '@nestjs/common';
import { AuditAction } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query?: { group?: string }) {
    return this.prisma.siteSettings.findMany({
      where: query?.group ? { group: query.group } : {},
      orderBy: [{ group: 'asc' }, { key: 'asc' }],
    });
  }

  async getByGroup(group: string) {
    const rows = await this.prisma.siteSettings.findMany({
      where: { group },
      orderBy: { key: 'asc' },
    });
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  }

  async upsert(
    key: string,
    value: unknown,
    meta: { group?: string; description?: string },
    actorId?: string,
  ) {
    const result = await this.prisma.siteSettings.upsert({
      where: { key },
      create: {
        key,
        value: value as object,
        group: meta.group,
        description: meta.description,
        updatedById: actorId,
      },
      update: {
        value: value as object,
        group: meta.group,
        description: meta.description,
        updatedById: actorId,
      },
    });
    await this.audit.log({
      actorId: actorId ?? null,
      action: AuditAction.UPDATE,
      entityType: 'site_setting',
      entityId: key,
      metadata: { group: meta.group },
    });
    return result;
  }

  async remove(key: string, actorId?: string) {
    const row = await this.prisma.siteSettings.findUnique({ where: { key } });
    if (!row) throw new NotFoundException('Setting not found');
    const result = await this.prisma.siteSettings.delete({ where: { key } });
    await this.audit.log({
      actorId: actorId ?? null,
      action: AuditAction.DELETE,
      entityType: 'site_setting',
      entityId: key,
      metadata: { group: row.group },
    });
    return result;
  }
}
