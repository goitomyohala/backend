import { Injectable, NotFoundException } from '@nestjs/common';
import { AuditAction } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';

@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listRoles() {
    return this.prisma.role.findMany({
      orderBy: { name: 'asc' },
      include: {
        permissions: {
          include: { permission: { select: { id: true, name: true } } },
        },
        _count: { select: { users: true } },
      },
    });
  }

  async listPermissions() {
    return this.prisma.permission.findMany({ orderBy: { name: 'asc' } });
  }

  async setRolePermissions(roleId: string, permissionIds: string[]) {
    const role = await this.prisma.role.findUnique({ where: { id: roleId } });
    if (!role) throw new NotFoundException('Role not found');
    if (role.name === 'OWNER') {
      // OWNER implicitly has all permissions; keep catalog in sync anyway.
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { roleId } });
      if (permissionIds.length) {
        await tx.rolePermission.createMany({
          data: permissionIds.map((permissionId) => ({ roleId, permissionId })),
          skipDuplicates: true,
        });
      }
      const updated = await tx.role.findUniqueOrThrow({
        where: { id: roleId },
        include: {
          permissions: {
            include: { permission: { select: { id: true, name: true } } },
          },
        },
      });
      await this.audit.log({
        action: AuditAction.UPDATE,
        entityType: 'role',
        entityId: roleId,
        metadata: {
          role: role.name,
          permissionIds,
          permissionCount: permissionIds.length,
        },
      });
      return updated;
    });
  }
}
