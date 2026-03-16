import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ApiError } from '../common/errors';

@Injectable()
export class TimeBlocksService {
  constructor(private readonly prisma: PrismaService) {}

  create(userId: string, input: { title: string; description?: string; type: any; startTime: Date; endTime: Date; repeatRule?: string; isFixed?: boolean; isActive?: boolean }) {
    return this.prisma.timeBlock.create({
      data: {
        userId,
        title: input.title,
        description: input.description,
        type: input.type,
        startTime: input.startTime,
        endTime: input.endTime,
        repeatRule: input.repeatRule,
        isFixed: input.isFixed ?? true,
        isActive: input.isActive ?? true,
      },
    });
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
    return this.getById(userId, id);
  }

  async delete(userId: string, id: string) {
    const res = await this.prisma.timeBlock.deleteMany({ where: { id, userId } });
    if (res.count === 0) throw new ApiError('NOT_FOUND', 'Time block not found');
    return { success: true as const };
  }
}

