import { Module } from '@nestjs/common';
import { RolesService } from './roles.service';
import { AdminRolesController } from './admin-roles.controller';
import { AdminPermissionsController } from '../permissions/permissions.controller';

@Module({
  controllers: [AdminRolesController, AdminPermissionsController],
  providers: [RolesService],
  exports: [RolesService],
})
export class RolesModule {}
