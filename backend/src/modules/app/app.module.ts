import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';
import { TasksModule } from '../tasks/tasks.module';
import { TimeBlocksModule } from '../time-blocks/time-blocks.module';
import { UsersModule } from '../users/users.module';
import { ScheduleModule } from '../schedule/schedule.module';
import { AnalyticsModule } from '../analytics/analytics.module';
import { GoogleCalendarModule } from '../google-calendar/google-calendar.module';
import { RecommendationsModule } from '../recommendations/recommendations.module';
import { AppController } from './app.controller';

@Module({
  controllers: [AppController],
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    AuthModule,
    UsersModule,
    TasksModule,
    TimeBlocksModule,
    ScheduleModule,
    AnalyticsModule,
    RecommendationsModule,
    GoogleCalendarModule,
  ],
})
export class AppModule {}
