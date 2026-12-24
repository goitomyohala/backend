import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ArrayMaxSize, IsArray, IsUUID } from 'class-validator';
import { RolesService } from './roles.service';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';

export class SetPermissionsDto {
  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID('4', { each: true })
  permissionIds: string[];
}

@Controller('admin/roles')
@UseGuards(RolesGuard)
@Roles('OWNER', 'ADMIN')
export class AdminRolesController {
  constructor(private readonly roles: RolesService) {}

  @Get()
  list() {
    return this.roles.listRoles();
  }

  @Put(':id/permissions')
  @Roles('OWNER')
  setPermissions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetPermissionsDto,
  ) {
    return this.roles.setRolePermissions(id, dto.permissionIds);
  }
}
