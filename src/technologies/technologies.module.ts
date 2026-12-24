import { Module } from '@nestjs/common';
import { TechnologiesController } from './technologies.controller';
import { AdminTechnologiesController } from './admin-technologies.controller';
import { TechnologiesService } from './technologies.service';

@Module({
  controllers: [TechnologiesController, AdminTechnologiesController],
  providers: [TechnologiesService],
})
export class TechnologiesModule {}
