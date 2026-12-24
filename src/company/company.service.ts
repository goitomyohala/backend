import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class CompanyService {
  constructor(private readonly prisma: PrismaService) {}

  async getProfile() {
    const profile = await this.prisma.companyProfile.findFirst({
      orderBy: { updatedAt: 'desc' },
    });
    if (!profile) throw new NotFoundException('Company profile not configured');
    return profile;
  }

  async updateProfile(dto: CompanyProfileInput, actorId?: string) {
    const existing = await this.prisma.companyProfile.findFirst({
      orderBy: { updatedAt: 'desc' },
    });
    const data = { ...dto, ...(actorId ? { updatedById: actorId } : {}) };
    if (existing) {
      return this.prisma.companyProfile.update({
        where: { id: existing.id },
        data: data as Prisma.CompanyProfileUpdateInput,
      });
    }
    return this.prisma.companyProfile.create({
      data: {
        name: dto.name ?? 'COBEL TECH SOLUTIONS',
        ...data,
      } as Prisma.CompanyProfileUncheckedCreateInput,
    });
  }
}

export interface CompanyProfileInput {
  name?: string;
  legalName?: string;
  tagline?: string;
  about?: string;
  mission?: string;
  vision?: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  country?: string;
  registrationNo?: string;
  taxId?: string;
  logoUrl?: string;
  faviconUrl?: string;
  socials?: Record<string, string>;
}
