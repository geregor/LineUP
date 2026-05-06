import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ApiError } from '../common/errors';

@Injectable()
export class TagsService {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: string) {
    return this.prisma.tag.findMany({
      where: { userId },
      orderBy: { name: 'asc' },
    });
  }

  async create(userId: string, input: { name: string; color?: string }) {
    const existing = await this.prisma.tag.findUnique({
      where: { userId_name: { userId, name: input.name } },
    });
    if (existing) throw new ApiError('CONFLICT', 'Tag with this name already exists');
    return this.prisma.tag.create({
      data: { userId, name: input.name, color: input.color ?? '#6B7280' },
    });
  }

  async update(userId: string, id: string, input: { name?: string; color?: string }) {
    const tag = await this.prisma.tag.findFirst({ where: { id, userId } });
    if (!tag) throw new ApiError('NOT_FOUND', 'Tag not found');

    if (input.name && input.name !== tag.name) {
      const existing = await this.prisma.tag.findUnique({
        where: { userId_name: { userId, name: input.name } },
      });
      if (existing) throw new ApiError('CONFLICT', 'Tag with this name already exists');
    }

    return this.prisma.tag.update({ where: { id }, data: input });
  }

  async delete(userId: string, id: string) {
    const tag = await this.prisma.tag.findFirst({ where: { id, userId } });
    if (!tag) throw new ApiError('NOT_FOUND', 'Tag not found');
    await this.prisma.tag.delete({ where: { id } });
    return { success: true as const };
  }
}
