import { Global, Module } from '@nestjs/common';
import { AuditLogsService } from './audit-logs.service';
import { AuditService } from './audit.service';
import { AdminAuditLogsController } from './audit-logs.controller';

@Global()
@Module({
  controllers: [AdminAuditLogsController],
  providers: [AuditLogsService, AuditService],
  exports: [AuditService],
})
export class AuditLogsModule {}
