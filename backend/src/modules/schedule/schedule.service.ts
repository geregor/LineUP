import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ScheduleService {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: string, from: Date, to: Date) {
    return this.prisma.scheduleEntry.findMany({
      where: {
        userId,
        AND: [{ endTime: { gte: from } }, { startTime: { lte: to } }],
      },
      orderBy: { startTime: 'asc' },
    });
  }

  async rebuild(userId: string, from: Date, to: Date, includeRecommendations: boolean) {
    const entries = await this.list(userId, from, to);

    // MVP implementation: return deterministic rebuild stats without schedule mutation.
    return {
      rebuildId: randomUUID(),
      updatedEntries: entries.length,
      skippedTasks: 0,
      overloadDays: [] as string[],
      generatedRecommendations: includeRecommendations ? 0 : 0,
    };
  }
}
