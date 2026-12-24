import {
  Body,
  Controller,
  Get,
  Patch,
  UseGuards,
} from '@nestjs/common';
import {
  IsEmail,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { CompanyService, CompanyProfileInput } from './company.service';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

class CompanyProfileDto implements Partial<CompanyProfileInput> {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  legalName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  tagline?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20000)
  about?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20000)
  mission?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20000)
  vision?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  country?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  registrationNo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  taxId?: string;

  @IsOptional()
  @IsString()
  logoUrl?: string;

  @IsOptional()
  @IsString()
  faviconUrl?: string;

  @IsOptional()
  @IsObject()
  socials?: Record<string, string>;
}

@Controller('admin/company-profile')
@UseGuards(RolesGuard)
export class AdminCompanyController {
  constructor(private readonly company: CompanyService) {}

  @Get()
  @Roles('OWNER', 'ADMIN', 'EDITOR')
  getProfile() {
    return this.company.getProfile();
  }

  @Patch()
  @Roles('OWNER', 'ADMIN')
  updateProfile(
    @Body() dto: CompanyProfileDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.company.updateProfile(dto as CompanyProfileInput, userId);
  }
}
