import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ApiError } from '../common/errors';
import { ScheduleService } from '../schedule/schedule.service';

@Injectable()
export class TimeBlocksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly schedule: ScheduleService,
  ) {}

  async create(userId: string, input: { title: string; description?: string; color?: string | null; type: any; startTime: Date; endTime: Date; repeatRule?: string; isFixed?: boolean; isActive?: boolean }) {
    const autoRepeatRule = input.type === 'sleep' && !input.repeatRule ? 'FREQ=DAILY' : input.repeatRule;

    const block = await this.prisma.timeBlock.create({
      data: {
        userId,
        title: input.title,
        description: input.description,
        color: input.color ?? null,
        type: input.type,
        startTime: input.startTime,
        endTime: input.endTime,
        repeatRule: autoRepeatRule,
        isFixed: input.isFixed ?? true,
        isActive: input.isActive ?? true,
      },
    });

    await this.rebuildFromNow(userId);
    return block;
  }

  list(userId: string, input: { from?: Date; to?: Date; isActive?: boolean }) {
    const where: any = { userId };
    if (input.isActive !== undefined) where.isActive = input.isActive;
    if (input.from || input.to) {
      where.AND = [
        input.from ? { endTime: { gte: input.from } } : {},
        input.to ? { startTime: { lte: input.to } } : {},
      ];
    }
    return this.prisma.timeBlock.findMany({
      where,
      orderBy: { startTime: 'asc' },
    });
  }

  async getById(userId: string, id: string) {
    const tb = await this.prisma.timeBlock.findFirst({ where: { id, userId } });
    if (!tb) throw new ApiError('NOT_FOUND', 'Time block not found');
    return tb;
  }

  async update(userId: string, id: string, data: any) {
    const res = await this.prisma.timeBlock.updateMany({ where: { id, userId }, data });
    if (res.count === 0) throw new ApiError('NOT_FOUND', 'Time block not found');

    // If block is being disabled, immediately remove its future schedule entries
    if (data.isActive === false) {
      await this.prisma.scheduleEntry.deleteMany({
        where: { userId, timeBlockId: id, startTime: { gte: new Date() } },
      });
    }

    await this.rebuildFromNow(userId);
    return this.getById(userId, id);
  }

  async delete(userId: string, id: string) {
    // Remove future entries before deleting the block (FK sets null on delete, but rebuild needs to happen anyway)
    await this.prisma.scheduleEntry.deleteMany({
      where: { userId, timeBlockId: id, startTime: { gte: new Date() } },
    });

    const res = await this.prisma.timeBlock.deleteMany({ where: { id, userId } });
    if (res.count === 0) throw new ApiError('NOT_FOUND', 'Time block not found');

    await this.rebuildFromNow(userId);
    return { success: true as const };
  }

  private async rebuildFromNow(userId: string) {
    const now = new Date();
    const twoWeeksOut = new Date(now);
    twoWeeksOut.setDate(twoWeeksOut.getDate() + 14);
    // Fire-and-forget — don't block the API response
    this.schedule.rebuild(userId, now, twoWeeksOut, false).catch(() => {});
  }
}
