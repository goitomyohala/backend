import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { UserStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import { PrismaService } from '../database/prisma.service';
import { AuthenticatedUser } from '../common/interfaces/auth-user.interface';
import { PaginationDto, paginate, paginationParams } from '../common/dto/pagination.dto';
import { IsEnum, IsOptional } from 'class-validator';
import { AuditAction } from '@prisma/client';
import { AuditService } from '../audit-logs/audit.service';

export class UserQueryDto extends PaginationDto {
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findByEmailWithRoles(email: string) {
    return this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      include: {
        roles: {
          include: {
            role: {
              include: {
                permissions: { include: { permission: true } },
              },
            },
          },
        },
      },
    });
  }

  async findById(id: string) {
    return this.prisma.user.findUnique({ where: { id } });
  }

  toAuthenticatedUser(user: {
    id: string;
    email: string;
    roles: { role: { name: string; permissions: { permission: { name: string } }[] } }[];
  }): AuthenticatedUser {
    const roles = [...new Set(user.roles.map((ur) => ur.role.name))];
    const permissions = [
      ...new Set(
        user.roles.flatMap((ur) =>
          ur.role.permissions.map((rp) => rp.permission.name),
        ),
      ),
    ];
    return { id: user.id, email: user.email, roles, permissions };
  }

  // ── Admin ──

  private static readonly adminInclude = {
    roles: {
      include: {
        role: {
          select: {
            id: true,
            name: true,
            permissions: { include: { permission: { select: { id: true, name: true } } } },
          },
        },
      },
    },
  } as const;

  async findAllAdmin(query: UserQueryDto) {
    const where = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' as const } },
              { email: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: {
          id: true, email: true, name: true, avatarUrl: true, status: true,
          lastLoginAt: true, createdAt: true, updatedAt: true,
          roles: {
            select: { role: { select: { id: true, name: true } } },
          },
        },
        orderBy: { createdAt: 'desc' },
        ...paginationParams(query),
      }),
      this.prisma.user.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async findOneAdmin(id: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      include: UsersService.adminInclude,
    });
    if (!user) throw new NotFoundException('User not found');
    const { passwordHash: _omit, ...rest } = user as Record<string, unknown>;
    return rest;
  }

  async createAdmin(dto: {
    email: string;
    name: string;
    password: string;
    roleNames?: string[];
  }) {
    const email = dto.email.toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) throw new ConflictException('Email already in use');

    const roles = dto.roleNames?.length
      ? await this.prisma.role.findMany({ where: { name: { in: dto.roleNames } } })
      : [];
    if (dto.roleNames?.length && roles.length !== dto.roleNames.length) {
      throw new NotFoundException('One or more roles not found');
    }

    return this.prisma.user.create({
      data: {
        email,
        name: dto.name,
        passwordHash: await argon2.hash(dto.password),
        roles: { create: roles.map((r) => ({ roleId: r.id })) },
      },
      include: UsersService.adminInclude,
    });
  }

  async updateAdmin(
    id: string,
    dto: {
      name?: string;
      email?: string;
      status?: UserStatus;
      password?: string;
      roleNames?: string[];
    },
  ) {
    await this.findOneAdmin(id);

    const data: Record<string, unknown> = {
      name: dto.name,
      status: dto.status,
      updatedAt: new Date(),
    };
    if (dto.email) data.email = dto.email.toLowerCase();
    if (dto.password) {
      data.passwordHash = await argon2.hash(dto.password);
      await this.prisma.refreshToken.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.roleNames) {
        const roles = await tx.role.findMany({ where: { name: { in: dto.roleNames } } });
        if (roles.length !== dto.roleNames.length) {
          throw new NotFoundException('One or more roles not found');
        }
        await tx.userRole.deleteMany({ where: { userId: id } });
        await tx.userRole.createMany({
          data: roles.map((r) => ({ userId: id, roleId: r.id })),
        });
        await this.audit.log({
          action: AuditAction.UPDATE,
          entityType: 'user_role',
          entityId: id,
          metadata: { roleNames: dto.roleNames },
        });
      }
      const updated = await tx.user.update({
        where: { id },
        data,
        include: UsersService.adminInclude,
      });
      const { passwordHash: _omit, ...rest } = updated as Record<string, unknown>;
      return rest;
    });
  }

  async removeAdmin(id: string, actorId?: string) {
    if (id === actorId) throw new ConflictException('You cannot delete your own account');
    await this.findOneAdmin(id);
    await this.prisma.$transaction([
      this.prisma.refreshToken.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      this.prisma.user.update({
        where: { id },
        data: { status: UserStatus.DELETED, deletedAt: new Date() },
      }),
    ]);
    return { success: true };
  }
}
