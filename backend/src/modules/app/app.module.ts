import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule as NestScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';
import { TasksModule } from '../tasks/tasks.module';
import { TimeBlocksModule } from '../time-blocks/time-blocks.module';
import { UsersModule } from '../users/users.module';
import { ScheduleModule } from '../schedule/schedule.module';
import { AnalyticsModule } from '../analytics/analytics.module';
import { GoogleCalendarModule } from '../google-calendar/google-calendar.module';
import { RecommendationsModule } from '../recommendations/recommendations.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AppController } from './app.controller';

@Module({
  controllers: [AppController],
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    NestScheduleModule.forRoot(),
    ThrottlerModule.forRoot([{ name: 'auth', ttl: 60_000, limit: 5 }]),
    PrismaModule,
    AuthModule,
    UsersModule,
    TasksModule,
    TimeBlocksModule,
    ScheduleModule,
    AnalyticsModule,
    RecommendationsModule,
    GoogleCalendarModule,
    NotificationsModule,
  ],
})
export class AppModule {}
