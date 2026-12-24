import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuditLogsService, AuditLogQueryDto } from './audit-logs.service';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';

@Controller('admin/audit-logs')
@UseGuards(RolesGuard)
@Roles('OWNER', 'ADMIN')
export class AdminAuditLogsController {
  constructor(private readonly auditLogs: AuditLogsService) {}

  @Get()
  findAll(@Query() query: AuditLogQueryDto) {
    return this.auditLogs.findAll(query);
  }
}
