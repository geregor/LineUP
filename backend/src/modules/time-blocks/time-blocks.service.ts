import { Injectable } from '@nestjs/common';
import { Prisma, TimeBlockAvailabilityMode, TimeBlockType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ApiError } from '../common/errors';
import { ScheduleService } from '../schedule/schedule.service';

type TimeBlockUpdateData = {
  title?: string;
  description?: string | null;
  type?: TimeBlockType;
  startTime?: Date;
  endTime?: Date;
  repeatRule?: string | null;
  isFixed?: boolean;
  isActive?: boolean;
  availabilityMode?: TimeBlockAvailabilityMode;
  color?: string | null;
};

@Injectable()
export class TimeBlocksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly schedule: ScheduleService,
  ) {}

  async create(userId: string, input: { title: string; description?: string; color?: string | null; type: any; startTime: Date; endTime: Date; repeatRule?: string; isFixed?: boolean; isActive?: boolean; availabilityMode?: TimeBlockAvailabilityMode }) {
    this.assertValidInterval(input.startTime, input.endTime);
    const mode = input.availabilityMode ?? TimeBlockAvailabilityMode.visual_only;
    if (mode === TimeBlockAvailabilityMode.allows_tasks) {
      await this.assertAllowsTasksOutsideWorkHours(userId, input.startTime, input.endTime);
    }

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
        availabilityMode: input.availabilityMode ?? TimeBlockAvailabilityMode.visual_only,
      },
    });

    await this.rebuildFrom(userId, input.startTime);
    return block;
  }

  list(userId: string, input: { from?: Date; to?: Date; isActive?: boolean }) {
    const where: Prisma.TimeBlockWhereInput = { userId };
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

  async update(userId: string, id: string, data: TimeBlockUpdateData) {
    const existing = await this.getById(userId, id);
    const effectiveStart = data.startTime ? new Date(data.startTime) : existing.startTime;
    const effectiveEnd = data.endTime ? new Date(data.endTime) : existing.endTime;
    this.assertValidInterval(effectiveStart, effectiveEnd);

    const incomingMode: TimeBlockAvailabilityMode | undefined = data.availabilityMode;
    if (incomingMode === TimeBlockAvailabilityMode.allows_tasks || data.startTime || data.endTime) {
      const effectiveMode = incomingMode ?? existing.availabilityMode;
      if (effectiveMode === TimeBlockAvailabilityMode.allows_tasks) {
        await this.assertAllowsTasksOutsideWorkHours(userId, effectiveStart, effectiveEnd);
      }
    }

    const res = await this.prisma.timeBlock.updateMany({ where: { id, userId }, data });
    if (res.count === 0) throw new ApiError('NOT_FOUND', 'Time block not found');

    // Блок деактивируется — удаляем его будущие записи в расписании
    if (data.isActive === false) {
      await this.prisma.scheduleEntry.deleteMany({
        where: { userId, timeBlockId: id, startTime: { gte: new Date() } },
      });
    }

    const nextStart = data.startTime ? new Date(data.startTime) : existing.startTime;
    await this.rebuildFrom(userId, nextStart < existing.startTime ? nextStart : existing.startTime);
    return this.getById(userId, id);
  }

  async delete(userId: string, id: string) {
    const existing = await this.getById(userId, id);

    // Удаляем будущие записи до удаления блока: FK обнулит ссылки, но перестройка расписания нужна в любом случае
    await this.prisma.scheduleEntry.deleteMany({
      where: { userId, timeBlockId: id, startTime: { gte: new Date() } },
    });

    const res = await this.prisma.timeBlock.deleteMany({ where: { id, userId } });
    if (res.count === 0) throw new ApiError('NOT_FOUND', 'Time block not found');

    await this.rebuildFrom(userId, existing.startTime);
    return { success: true as const };
  }

  private async assertAllowsTasksOutsideWorkHours(userId: string, startTime: Date, endTime: Date) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { preferredDayStart: true, preferredDayEnd: true },
    });
    if (!user?.preferredDayStart || !user.preferredDayEnd) return;

    const workStart = user.preferredDayStart.getUTCHours() * 60 + user.preferredDayStart.getUTCMinutes();
    const workEnd = user.preferredDayEnd.getUTCHours() * 60 + user.preferredDayEnd.getUTCMinutes();
    const blockStart = startTime.getUTCHours() * 60 + startTime.getUTCMinutes();
    const blockEnd = endTime.getUTCHours() * 60 + endTime.getUTCMinutes();

    const overlaps = blockStart < workEnd && blockEnd > workStart;
    if (overlaps) {
      const fmt = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
      throw new ApiError(
        'VALIDATION_ERROR',
        `Блок "Разрешить задачи" (${fmt(blockStart)}–${fmt(blockEnd)}) пересекается с рабочим временем (${fmt(workStart)}–${fmt(workEnd)}). Задачи и так доступны в рабочее время — используйте этот режим только за его пределами.`,
      );
    }
  }

  private assertValidInterval(startTime: Date, endTime: Date) {
    if (Number.isNaN(startTime.getTime()) || Number.isNaN(endTime.getTime())) {
      throw new ApiError('VALIDATION_ERROR', 'Некорректное время временного блока');
    }
    if (endTime <= startTime) {
      throw new ApiError('VALIDATION_ERROR', 'Конец временного блока должен быть позже начала');
    }

    const durationMin = Math.round((endTime.getTime() - startTime.getTime()) / 60000);
    if (durationMin < 15) {
      throw new ApiError('VALIDATION_ERROR', 'Временной блок должен быть не меньше 15 минут');
    }
    if (durationMin > 24 * 60) {
      throw new ApiError('VALIDATION_ERROR', 'Временной блок не должен быть длиннее 24 часов');
    }
  }

  private async rebuildFrom(userId: string, affectedStart?: Date) {
    const now = new Date();
    const from = affectedStart && affectedStart < now ? affectedStart : now;
    const twoWeeksOut = new Date(now);
    twoWeeksOut.setDate(twoWeeksOut.getDate() + 14);
    await this.schedule.rebuild(userId, from, twoWeeksOut, false);
  }
}
