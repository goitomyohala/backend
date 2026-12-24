import { Module } from '@nestjs/common';
import { SettingsService } from './settings.service';
import { AdminSettingsController } from './admin-settings.controller';

@Module({
  controllers: [AdminSettingsController],
  providers: [SettingsService],
})
export class SettingsModule {}
