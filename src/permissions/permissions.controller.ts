import { Controller, Get, UseGuards } from '@nestjs/common';
import { RolesService } from '../roles/roles.service';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';

@Controller('admin/permissions')
@UseGuards(RolesGuard)
@Roles('OWNER', 'ADMIN')
export class AdminPermissionsController {
  constructor(private readonly roles: RolesService) {}

  @Get()
  list() {
    return this.roles.listPermissions();
  }
}
