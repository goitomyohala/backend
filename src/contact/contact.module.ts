import { Module } from '@nestjs/common';
import { ContactController } from './contact.controller';
import { AdminInquiriesController } from './admin-inquiries.controller';
import { ContactService } from './contact.service';

@Module({
  controllers: [ContactController, AdminInquiriesController],
  providers: [ContactService],
})
export class ContactModule {}
