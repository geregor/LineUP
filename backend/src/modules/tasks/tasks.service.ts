import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ApiError } from '../common/errors';
import { TaskStatus } from '@prisma/client';

@Injectable()
export class TasksService {
  constructor(private readonly prisma: PrismaService) {}

  create(userId: string, input: { title: string; description?: string; deadline?: Date | null; preferredStart?: Date | null; durationMin: number; priority?: number; complexity?: number; isSplitAllowed?: boolean }) {
    return this.prisma.task.create({
      data: {
        userId,
        title: input.title,
        description: input.description,
        deadline: input.deadline ?? null,
        preferredStart: input.preferredStart ?? null,
        durationMin: input.durationMin,
        priority: input.priority ?? 3,
        complexity: input.complexity ?? 3,
        isSplitAllowed: input.isSplitAllowed ?? false,
      },
    });
  }

  async getById(userId: string, id: string) {
    const task = await this.prisma.task.findFirst({ where: { id, userId } });
    if (!task) throw new ApiError('NOT_FOUND', 'Task not found');
    return task;
  }

  list(userId: string, input: { status?: TaskStatus; from?: Date; to?: Date; page: number; limit: number }) {
    const where: any = { userId };
    if (input.status) where.status = input.status;
    if (input.from || input.to) {
      where.createdAt = {};
      if (input.from) where.createdAt.gte = input.from;
      if (input.to) where.createdAt.lte = input.to;
    }

    return this.prisma.$transaction([
      this.prisma.task.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (input.page - 1) * input.limit,
        take: input.limit,
      }),
      this.prisma.task.count({ where }),
    ]);
  }

  update(userId: string, id: string, input: Partial<{ title: string; description: string | null; deadline: Date | null; preferredStart: Date | null; durationMin: number; priority: number; complexity: number; status: TaskStatus; isSplitAllowed: boolean; completedAt: Date | null }>) {
    return this.prisma.task.updateMany({
      where: { id, userId },
      data: input,
    });
  }

  async delete(userId: string, id: string) {
    const res = await this.prisma.task.deleteMany({ where: { id, userId } });
    if (res.count === 0) throw new ApiError('NOT_FOUND', 'Task not found');
    return { success: true as const };
  }
}
