import { Controller, Get } from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator';
import { CompanyService } from './company.service';

@Controller('company-profile')
export class CompanyController {
  constructor(private readonly company: CompanyService) {}

  @Public()
  @Get()
  getProfile() {
    return this.company.getProfile();
  }
}
