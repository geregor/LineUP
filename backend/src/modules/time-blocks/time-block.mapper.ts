import type { TimeBlock } from '@prisma/client';

export function toTimeBlockResponse(tb: TimeBlock) {
  return {
    id: tb.id,
    userId: tb.userId,
    title: tb.title,
    description: tb.description,
    color: tb.color,
    type: tb.type,
    startTime: tb.startTime.toISOString(),
    endTime: tb.endTime.toISOString(),
    repeatRule: tb.repeatRule,
    isFixed: tb.isFixed,
    isActive: tb.isActive,
    availabilityMode: tb.availabilityMode,
    createdAt: tb.createdAt.toISOString(),
    updatedAt: tb.updatedAt.toISOString(),
  };
}

export function toTimeBlockListItem(tb: TimeBlock) {
  return {
    id: tb.id,
    userId: tb.userId,
    title: tb.title,
    description: tb.description,
    type: tb.type,
    color: tb.color,
    startTime: tb.startTime.toISOString(),
    endTime: tb.endTime.toISOString(),
    repeatRule: tb.repeatRule,
    isFixed: tb.isFixed,
    isActive: tb.isActive,
    availabilityMode: tb.availabilityMode,
    createdAt: tb.createdAt.toISOString(),
    updatedAt: tb.updatedAt.toISOString(),
  };
}
