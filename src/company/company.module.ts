import { Module } from '@nestjs/common';
import { CompanyController } from './company.controller';
import { AdminCompanyController } from './admin-company.controller';
import { CompanyService } from './company.service';

@Module({
  controllers: [CompanyController, AdminCompanyController],
  providers: [CompanyService],
})
export class CompanyModule {}
