import { Module } from '@nestjs/common';
import { ScheduleController } from './schedule.controller';
import { ScheduleService } from './schedule.service';
import { EodRescheduleService } from './eod-reschedule.service';

@Module({
  controllers: [ScheduleController],
  providers: [ScheduleService, EodRescheduleService],
  exports: [ScheduleService, EodRescheduleService],
})
export class ScheduleModule {}
