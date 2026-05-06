import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  async search(userId: string, query: string) {
    if (query.length < 2) return { tasks: [], timeBlocks: [] };

    const [tasks, timeBlocks] = await Promise.all([
      this.prisma.task.findMany({
        where: { userId, title: { contains: query, mode: 'insensitive' } },
        take: 5,
        orderBy: { createdAt: 'desc' },
        select: { id: true, title: true, status: true, deadline: true },
      }),
      this.prisma.timeBlock.findMany({
        where: { userId, title: { contains: query, mode: 'insensitive' } },
        take: 5,
        select: { id: true, title: true, type: true, startTime: true },
      }),
    ]);

    return { tasks, timeBlocks };
  }
}
