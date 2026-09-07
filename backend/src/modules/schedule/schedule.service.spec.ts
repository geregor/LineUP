import { Test } from '@nestjs/testing';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { TaskStatus, TimeBlockAvailabilityMode, TimeBlockType } from '@prisma/client';
import { ScheduleService } from './schedule.service';
import { PrismaService } from '../prisma/prisma.service';
import { normalizeIntervals, roundUpToSlot } from '../common/interval-utils';

function buildTask(overrides: Partial<any> = {}) {
  return {
    id: 'task-1',
    title: 'Task 1',
    priority: 2,
    durationMin: 60,
    deadline: null,
    actualStart: null,
    createdAt: new Date('2026-04-25T08:00:00Z'),
    status: TaskStatus.pending,
    repeatRule: null,
    dependencies: [],
    ...overrides,
  };
}

describe('ScheduleService', () => {
  let service: ScheduleService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      task: {
        findMany: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      timeBlock: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      scheduleEntry: {
        findMany: jest.fn().mockResolvedValue([]),
        deleteMany: jest.fn(),
        createMany: jest.fn(),
        update: jest.fn(),
        findFirst: jest.fn(),
      },
      scheduleSnapshotItem: {
        deleteMany: jest.fn(),
        createMany: jest.fn(),
        groupBy: jest.fn().mockResolvedValue([]),
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      $transaction: jest.fn(async (arg: any) => (Array.isArray(arg) ? Promise.all(arg) : arg(prisma))),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        ScheduleService,
        { provide: PrismaService, useValue: prisma },
        { provide: EventEmitter2, useValue: { emit: jest.fn() } },
      ],
    }).compile();

    service = moduleRef.get(ScheduleService);
    jest.spyOn(service, 'saveSnapshot').mockResolvedValue({
      id: '00000000-0000-0000-0000-000000000001',
      createdByAction: 'manual_rebuild',
      createdAt: new Date().toISOString(),
      itemsCount: 0,
    });
  });

  it('rebuild() with no tasks returns empty schedule and no conflicts', async () => {
    prisma.task.findMany.mockResolvedValueOnce([]);
    prisma.timeBlock.findMany.mockResolvedValueOnce([]);
    prisma.scheduleEntry.deleteMany.mockResolvedValueOnce({ count: 0 });

    const result = await service.rebuild(
      'user-1',
      new Date('2026-04-25T08:00:00Z'),
      new Date('2026-04-25T18:00:00Z'),
      false,
    );

    expect(result.updatedEntries).toBe(0);
    expect(result.conflicts).toEqual([]);
    expect(result.conflictDetails).toEqual([]);
    expect(result.skippedTasks).toBe(0);
  });

  it('rebuild() with one fitting task places it as schedule entry', async () => {
    prisma.task.findMany.mockResolvedValueOnce([buildTask()]);
    prisma.timeBlock.findMany.mockResolvedValueOnce([]);
    prisma.scheduleEntry.deleteMany.mockResolvedValueOnce({ count: 0 });
    prisma.scheduleEntry.createMany.mockResolvedValue({ count: 1 });
    prisma.task.update.mockResolvedValue({ id: 'task-1' });

    const result = await service.rebuild(
      'user-1',
      new Date('2026-04-25T08:00:00Z'),
      new Date('2026-04-25T18:00:00Z'),
      false,
    );

    expect(result.conflicts).toEqual([]);
    expect(prisma.scheduleEntry.createMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.arrayContaining([
        expect.objectContaining({
          taskId: 'task-1',
          startTime: new Date('2026-04-25T08:00:00Z'),
          endTime: new Date('2026-04-25T09:00:00Z'),
        }),
      ]),
    }));
  });

  it('rebuild() treats actualStart as an exact slot inside the planning range', async () => {
    prisma.task.findMany.mockResolvedValueOnce([
      buildTask({
        title: 'Fix fridge',
        actualStart: new Date('2026-05-07T13:30:00Z'),
        durationMin: 60,
      }),
    ]);
    prisma.timeBlock.findMany.mockResolvedValueOnce([]);
    prisma.user.findUnique
      .mockResolvedValueOnce({
        timezone: 'Europe/Moscow',
        preferredDayStart: new Date(Date.UTC(1970, 0, 1, 9, 0, 0)),
        preferredDayEnd: new Date(Date.UTC(1970, 0, 1, 20, 0, 0)),
      })
      .mockResolvedValueOnce(null);
    prisma.scheduleEntry.deleteMany.mockResolvedValueOnce({ count: 0 });
    prisma.scheduleEntry.createMany.mockResolvedValue({ count: 1 });
    prisma.task.update.mockResolvedValue({ id: 'task-1' });

    const result = await service.rebuild(
      'user-1',
      new Date('2026-05-07T00:00:00Z'),
      new Date('2026-05-09T00:00:00Z'),
      false,
    );

    expect(result.conflicts).toEqual([]);
    expect(prisma.scheduleEntry.createMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.arrayContaining([
        expect.objectContaining({
          taskId: 'task-1',
          startTime: new Date('2026-05-07T13:30:00Z'),
          endTime: new Date('2026-05-07T14:30:00Z'),
        }),
      ]),
    }));
  });

  it('rebuild() does not move an exact actualStart to a later free slot', async () => {
    prisma.task.findMany.mockResolvedValueOnce([
      buildTask({
        title: 'Exact busy slot',
        actualStart: new Date('2026-05-07T13:30:00Z'),
        durationMin: 60,
      }),
    ]);
    prisma.timeBlock.findMany.mockResolvedValueOnce([
      {
        id: 'tb-1',
        title: 'Busy',
        type: TimeBlockType.work,
        availabilityMode: TimeBlockAvailabilityMode.blocks_time,
        color: null,
        repeatRule: null,
        startTime: new Date('2026-05-07T13:00:00Z'),
        endTime: new Date('2026-05-07T14:00:00Z'),
      },
    ]);
    prisma.scheduleEntry.deleteMany.mockResolvedValueOnce({ count: 0 });
    prisma.scheduleEntry.createMany.mockResolvedValue({ count: 1 });

    const result = await service.rebuild(
      'user-1',
      new Date('2026-05-07T00:00:00Z'),
      new Date('2026-05-08T00:00:00Z'),
      false,
    );

    expect(result.conflicts).toEqual(['Exact busy slot']);
    expect(result.conflictDetails[0].reasonCode).toBe('NO_FREE_SLOT');
    expect(prisma.scheduleEntry.createMany).toHaveBeenCalledTimes(1);
    expect(prisma.scheduleEntry.createMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.arrayContaining([
        expect.objectContaining({
          timeBlockId: 'tb-1',
          entryType: 'time_block',
        }),
      ]),
    }));
  });

  it('rebuild() reserves exact actualStart before flexible high-priority tasks', async () => {
    prisma.task.findMany.mockResolvedValueOnce([
      buildTask({
        id: 'flexible-high',
        title: 'Flexible high',
        priority: 3,
        durationMin: 180,
        createdAt: new Date('2026-05-07T08:00:00Z'),
      }),
      buildTask({
        id: 'exact-low',
        title: 'Exact low',
        priority: 1,
        actualStart: new Date('2026-05-07T10:00:00Z'),
        durationMin: 60,
        createdAt: new Date('2026-05-07T08:01:00Z'),
      }),
    ]);
    prisma.timeBlock.findMany.mockResolvedValueOnce([]);
    prisma.scheduleEntry.deleteMany.mockResolvedValueOnce({ count: 0 });
    prisma.scheduleEntry.createMany.mockResolvedValue({ count: 2 });
    prisma.task.update.mockResolvedValue({ id: 'task' });

    const result = await service.rebuild(
      'user-1',
      new Date('2026-05-07T09:00:00Z'),
      new Date('2026-05-07T14:00:00Z'),
      false,
    );

    expect(result.conflicts).toEqual([]);
    expect(prisma.scheduleEntry.createMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.arrayContaining([
        expect.objectContaining({
          taskId: 'exact-low',
          startTime: new Date('2026-05-07T10:00:00Z'),
          endTime: new Date('2026-05-07T11:00:00Z'),
        }),
        expect.objectContaining({
          taskId: 'flexible-high',
          startTime: new Date('2026-05-07T11:00:00Z'),
          endTime: new Date('2026-05-07T14:00:00Z'),
        }),
      ]),
    }));
  });

  it('rebuild() keeps every occurrence of a repeating task instead of collapsing by taskId', async () => {
    prisma.task.findMany.mockResolvedValueOnce([
      buildTask({
        id: 'daily-task',
        title: 'Daily task',
        actualStart: new Date('2026-05-07T09:00:00Z'),
        durationMin: 60,
        repeatRule: 'FREQ=DAILY',
      }),
    ]);
    prisma.timeBlock.findMany.mockResolvedValueOnce([]);
    prisma.scheduleEntry.deleteMany.mockResolvedValueOnce({ count: 0 });
    prisma.scheduleEntry.createMany.mockResolvedValue({ count: 2 });
    prisma.task.update.mockResolvedValue({ id: 'daily-task' });

    const result = await service.rebuild(
      'user-1',
      new Date('2026-05-07T00:00:00Z'),
      new Date('2026-05-08T23:59:59Z'),
      false,
    );

    expect(result.conflicts).toEqual([]);
    expect(result.updatedEntries).toBe(2);
    expect(prisma.scheduleEntry.createMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.arrayContaining([
        expect.objectContaining({
          taskId: 'daily-task',
          startTime: new Date('2026-05-07T09:00:00Z'),
          endTime: new Date('2026-05-07T10:00:00Z'),
        }),
        expect.objectContaining({
          taskId: 'daily-task',
          startTime: new Date('2026-05-08T09:00:00Z'),
          endTime: new Date('2026-05-08T10:00:00Z'),
        }),
      ]),
    }));
    expect(prisma.task.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'daily-task' },
      data: expect.objectContaining({
        status: TaskStatus.scheduled,
        scheduledMinutes: 120,
      }),
    }));
  });

  it('rebuild() respects user preferred work hours', async () => {
    prisma.task.findMany.mockResolvedValueOnce([buildTask({ durationMin: 60 })]);
    prisma.timeBlock.findMany.mockResolvedValueOnce([]);
    prisma.user.findUnique
      .mockResolvedValueOnce({
        timezone: 'Europe/Moscow',
        preferredDayStart: new Date(Date.UTC(1970, 0, 1, 9, 0, 0)),
        preferredDayEnd: new Date(Date.UTC(1970, 0, 1, 20, 0, 0)),
      })
      .mockResolvedValueOnce(null);
    prisma.scheduleEntry.deleteMany.mockResolvedValueOnce({ count: 0 });
    prisma.scheduleEntry.createMany.mockResolvedValue({ count: 1 });
    prisma.task.update.mockResolvedValue({ id: 'task-1' });

    await service.rebuild(
      'user-1',
      new Date('2026-05-07T00:00:00Z'),
      new Date('2026-05-08T00:00:00Z'),
      false,
    );

    expect(prisma.scheduleEntry.createMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.arrayContaining([
        expect.objectContaining({
          taskId: 'task-1',
          startTime: new Date('2026-05-07T06:00:00Z'),
          endTime: new Date('2026-05-07T07:00:00Z'),
        }),
      ]),
    }));
  });

  it('rebuild() treats actualStart outside work hours as conflict', async () => {
    prisma.task.findMany.mockResolvedValueOnce([
      buildTask({
        title: 'Outside work',
        status: TaskStatus.scheduled,
        actualStart: new Date('2026-05-07T17:45:00Z'),
        durationMin: 60,
      }),
    ]);
    prisma.timeBlock.findMany.mockResolvedValueOnce([]);
    prisma.user.findUnique
      .mockResolvedValueOnce({
        timezone: 'Europe/Moscow',
        preferredDayStart: new Date(Date.UTC(1970, 0, 1, 9, 0, 0)),
        preferredDayEnd: new Date(Date.UTC(1970, 0, 1, 20, 0, 0)),
      })
      .mockResolvedValueOnce(null);
    prisma.scheduleEntry.deleteMany.mockResolvedValueOnce({ count: 0 });

    const result = await service.rebuild(
      'user-1',
      new Date('2026-05-07T00:00:00Z'),
      new Date('2026-05-08T00:00:00Z'),
      false,
    );

    expect(result.conflicts).toEqual(['Outside work']);
    expect(result.conflictDetails[0]).toMatchObject({
      taskTitle: 'Outside work',
      reasonCode: 'OUTSIDE_WORK_HOURS',
    });
    expect(prisma.scheduleEntry.createMany).not.toHaveBeenCalled();
    expect(prisma.task.updateMany).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        id: { in: ['task-1'] },
        status: TaskStatus.scheduled,
      },
      data: {
        status: TaskStatus.pending,
        scheduledMinutes: 0,
      },
    });
  });

  it('rebuild() with task longer than free slots puts task into conflicts', async () => {
    prisma.task.findMany.mockResolvedValueOnce([buildTask({ title: 'Too long', durationMin: 120 })]);
    prisma.timeBlock.findMany.mockResolvedValueOnce([
      {
        id: 'tb-1',
        title: 'Busy',
        type: TimeBlockType.work,
        availabilityMode: TimeBlockAvailabilityMode.blocks_time,
        color: null,
        repeatRule: null,
        startTime: new Date('2026-04-25T08:00:00Z'),
        endTime: new Date('2026-04-25T09:00:00Z'),
      },
      {
        id: 'tb-2',
        title: 'Busy 2',
        type: TimeBlockType.work,
        availabilityMode: TimeBlockAvailabilityMode.blocks_time,
        color: null,
        repeatRule: null,
        startTime: new Date('2026-04-25T09:30:00Z'),
        endTime: new Date('2026-04-25T18:00:00Z'),
      },
    ]);
    prisma.scheduleEntry.deleteMany.mockResolvedValueOnce({ count: 0 });
    prisma.scheduleEntry.createMany.mockResolvedValue({ count: 2 });

    const result = await service.rebuild(
      'user-1',
      new Date('2026-04-25T08:00:00Z'),
      new Date('2026-04-25T18:00:00Z'),
      false,
    );

    expect(result.conflicts).toEqual(['Too long']);
    expect(result.skippedTasks).toBe(1);
  });

  it('rebuild() places higher priority task first', async () => {
    prisma.task.findMany.mockResolvedValueOnce([
      buildTask({ id: 'low', title: 'Low', priority: 1, createdAt: new Date('2026-04-25T08:00:00Z') }),
      buildTask({ id: 'high', title: 'High', priority: 3, createdAt: new Date('2026-04-25T08:01:00Z') }),
    ]);
    prisma.timeBlock.findMany.mockResolvedValueOnce([]);
    prisma.scheduleEntry.deleteMany.mockResolvedValueOnce({ count: 0 });
    prisma.scheduleEntry.createMany.mockResolvedValue({ count: 2 });
    prisma.task.update.mockResolvedValue({ id: 'task' });

    await service.rebuild(
      'user-1',
      new Date('2026-04-25T08:00:00Z'),
      new Date('2026-04-25T18:00:00Z'),
      false,
    );

    const createdEntries = prisma.scheduleEntry.createMany.mock.calls
      .find((call: any[]) => Array.isArray(call[0]?.data) && call[0].data.some((entry: any) => entry.taskId))?.[0].data;
    expect(createdEntries[0].taskId).toBe('high');
    expect(createdEntries[1].taskId).toBe('low');
  });

  it('rebuild() sorts by earlier deadline before priority', async () => {
    prisma.task.findMany.mockResolvedValueOnce([
      buildTask({ id: 'later-deadline', title: 'Later', priority: 3, deadline: new Date('2026-04-25T12:00:00Z') }),
      buildTask({ id: 'earlier-deadline', title: 'Earlier', priority: 1, deadline: new Date('2026-04-25T10:00:00Z') }),
    ]);
    prisma.timeBlock.findMany.mockResolvedValueOnce([]);
    prisma.scheduleEntry.deleteMany.mockResolvedValueOnce({ count: 0 });
    prisma.scheduleEntry.createMany.mockResolvedValue({ count: 2 });
    prisma.task.update.mockResolvedValue({ id: 'task' });

    await service.rebuild(
      'user-1',
      new Date('2026-04-25T08:00:00Z'),
      new Date('2026-04-25T18:00:00Z'),
      false,
    );

    const createdEntries = prisma.scheduleEntry.createMany.mock.calls
      .find((call: any[]) => Array.isArray(call[0]?.data) && call[0].data.some((entry: any) => entry.taskId))?.[0].data;
    expect(createdEntries[0].taskId).toBe('earlier-deadline');
  });

  it('rebuild() sorts by actualStart when deadlines and priority are equal', async () => {
    prisma.task.findMany.mockResolvedValueOnce([
      buildTask({ id: 'later-start', title: 'Later start', priority: 2, actualStart: new Date('2026-04-25T10:00:00Z') }),
      buildTask({ id: 'earlier-start', title: 'Earlier start', priority: 2, actualStart: new Date('2026-04-25T09:00:00Z') }),
    ]);
    prisma.timeBlock.findMany.mockResolvedValueOnce([]);
    prisma.scheduleEntry.deleteMany.mockResolvedValueOnce({ count: 0 });
    prisma.scheduleEntry.createMany.mockResolvedValue({ count: 2 });
    prisma.task.update.mockResolvedValue({ id: 'task' });

    await service.rebuild(
      'user-1',
      new Date('2026-04-25T08:00:00Z'),
      new Date('2026-04-25T18:00:00Z'),
      false,
    );

    const createdEntries = prisma.scheduleEntry.createMany.mock.calls
      .find((call: any[]) => Array.isArray(call[0]?.data) && call[0].data.some((entry: any) => entry.taskId))?.[0].data;
    expect(createdEntries[0].taskId).toBe('earlier-start');
  });

  it('rebuild() still schedules task with deadline in the past if slot exists before it', async () => {
    prisma.task.findMany.mockResolvedValueOnce([
      buildTask({
        title: 'Past deadline task',
        deadline: new Date('2025-01-01T10:00:00Z'),
        createdAt: new Date('2025-01-01T07:00:00Z'),
      }),
    ]);
    prisma.timeBlock.findMany.mockResolvedValueOnce([]);
    prisma.scheduleEntry.deleteMany.mockResolvedValueOnce({ count: 0 });
    prisma.scheduleEntry.createMany.mockResolvedValue({ count: 1 });
    prisma.task.update.mockResolvedValue({ id: 'task-1' });

    const result = await service.rebuild(
      'user-1',
      new Date('2025-01-01T08:00:00Z'),
      new Date('2025-01-01T18:00:00Z'),
      false,
    );

    expect(result.conflicts).toEqual([]);
  });

  it('expandBlocks() with FREQ=DAILY expands one block per day in range', () => {
    const blocks = (service as any).expandBlocks(
      [{
        id: 'tb-1',
        title: 'Sleep',
        type: TimeBlockType.sleep,
        color: null,
        startTime: new Date('2026-04-25T22:00:00Z'),
        endTime: new Date('2026-04-26T06:00:00Z'),
        repeatRule: 'FREQ=DAILY',
      }],
      new Date('2026-04-25T00:00:00Z'),
      new Date('2026-04-27T23:59:59Z'),
    );

    expect(blocks).toHaveLength(3);
  });

  it('expandBlocks() with weekly BYDAY expands only matching weekdays', () => {
    const blocks = (service as any).expandBlocks(
      [{
        id: 'tb-1',
        title: 'Work',
        type: TimeBlockType.work,
        color: null,
        startTime: new Date('2026-04-20T09:00:00Z'),
        endTime: new Date('2026-04-20T11:00:00Z'),
        repeatRule: 'FREQ=WEEKLY;BYDAY=MO,WE,FR',
      }],
      new Date('2026-04-20T00:00:00Z'),
      new Date('2026-04-26T23:59:59Z'),
    );

    expect(blocks.map((item: any) => item.start.getUTCDay())).toEqual([1, 3, 5]);
  });

  it('buildAvailabilityWindows() returns intervals not overlapping busy intervals', () => {
    const windows = (service as any).buildAvailabilityWindows(
      [
        {
          id: 'tb-1',
          title: 'Busy',
          type: TimeBlockType.work,
          availabilityMode: TimeBlockAvailabilityMode.blocks_time,
          color: null,
          start: new Date('2026-04-25T09:00:00Z'),
          end: new Date('2026-04-25T10:00:00Z'),
        },
        {
          id: 'tb-2',
          title: 'Busy 2',
          type: TimeBlockType.meeting,
          availabilityMode: TimeBlockAvailabilityMode.blocks_time,
          color: null,
          start: new Date('2026-04-25T12:00:00Z'),
          end: new Date('2026-04-25T13:30:00Z'),
        },
      ],
      new Date('2026-04-25T08:00:00Z'),
      new Date('2026-04-25T18:00:00Z'),
    );

    expect(windows).toEqual([
      { start: new Date('2026-04-25T08:00:00Z'), end: new Date('2026-04-25T09:00:00Z') },
      { start: new Date('2026-04-25T10:00:00Z'), end: new Date('2026-04-25T12:00:00Z') },
      { start: new Date('2026-04-25T13:30:00Z'), end: new Date('2026-04-25T18:00:00Z') },
    ]);
  });

  it('list() loads overlapping schedule entries ordered by startTime', async () => {
    const entries = [{ id: 'entry-1' }];
    prisma.scheduleEntry.findMany.mockResolvedValueOnce(entries);

    const result = await service.list('user-1', new Date('2026-04-25T08:00:00Z'), new Date('2026-04-25T18:00:00Z'));

    expect(prisma.scheduleEntry.findMany).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        AND: [{ endTime: { gte: new Date('2026-04-25T08:00:00Z') } }, { startTime: { lte: new Date('2026-04-25T18:00:00Z') } }],
      },
      orderBy: { startTime: 'asc' },
    });
    expect(result).toBe(entries);
  });

  it('updateEntry() throws when entry is missing', async () => {
    prisma.scheduleEntry.findFirst.mockResolvedValueOnce(null);

    await expect(service.updateEntry('user-1', 'missing', { startTime: new Date() }))
      .rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('updateEntry() throws when entry is not a task', async () => {
    prisma.scheduleEntry.findFirst.mockResolvedValueOnce({
      id: 'entry-1',
      userId: 'user-1',
      entryType: 'time_block',
      taskId: null,
      startTime: new Date('2026-04-25T08:00:00Z'),
      endTime: new Date('2026-04-25T09:00:00Z'),
    });

    await expect(service.updateEntry('user-1', 'entry-1', { startTime: new Date() }))
      .rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('updateEntry() throws when end is not later than start', async () => {
    prisma.scheduleEntry.findFirst.mockResolvedValueOnce({
      id: 'entry-1',
      userId: 'user-1',
      entryType: 'task',
      taskId: 'task-1',
      startTime: new Date('2026-04-25T08:00:00Z'),
      endTime: new Date('2026-04-25T09:00:00Z'),
    });

    await expect(service.updateEntry('user-1', 'entry-1', {
      startTime: new Date('2026-04-25T10:00:00Z'),
      endTime: new Date('2026-04-25T09:00:00Z'),
    })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('updateEntry() updates schedule entry and task metadata', async () => {
    prisma.scheduleEntry.findFirst.mockResolvedValueOnce({
      id: 'entry-1',
      userId: 'user-1',
      entryType: 'task',
      taskId: 'task-1',
      startTime: new Date('2026-04-25T08:00:00Z'),
      endTime: new Date('2026-04-25T09:00:00Z'),
    });
    prisma.scheduleEntry.update.mockResolvedValueOnce({ id: 'entry-1', startTime: new Date('2026-04-25T10:00:00Z') });
    prisma.task.update.mockResolvedValueOnce({ id: 'task-1' });

    const result = await service.updateEntry('user-1', 'entry-1', {
      startTime: new Date('2026-04-25T10:00:00Z'),
      endTime: new Date('2026-04-25T11:30:00Z'),
    });

    expect(prisma.scheduleEntry.update).toHaveBeenCalled();
    expect(prisma.task.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'task-1' },
      data: expect.objectContaining({
        actualStart: new Date('2026-04-25T10:00:00Z'),
        durationMin: 90,
        scheduledMinutes: 90,
      }),
    }));
    expect(result).toEqual({ id: 'entry-1', startTime: new Date('2026-04-25T10:00:00Z') });
  });

  it('saveSnapshot() deletes previous snapshots and stores current entries', async () => {
    prisma.scheduleEntry.findMany.mockResolvedValueOnce([
      {
        id: 'entry-1',
        taskId: 'task-1',
        timeBlockId: null,
        entryType: 'task',
        startTime: new Date('2026-04-25T08:00:00Z'),
        endTime: new Date('2026-04-25T09:00:00Z'),
        status: 'planned',
        source: 'system',
        isLocked: false,
      },
    ]);
    prisma.scheduleSnapshotItem.createMany.mockResolvedValueOnce({ count: 1 });

    const result = await ScheduleService.prototype.saveSnapshot.call(service, 'user-1', 'manual_snapshot');

    expect(prisma.scheduleSnapshotItem.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
    expect(prisma.scheduleSnapshotItem.createMany).toHaveBeenCalled();
    expect(result.itemsCount).toBe(1);
  });

  it('listSnapshots() maps snapshot counts', async () => {
    prisma.scheduleSnapshotItem.groupBy.mockResolvedValueOnce([
      {
        snapshotGroupId: 'snapshot-1',
        createdByAction: 'manual_snapshot',
        snapshotCreatedAt: new Date('2026-04-25T12:00:00Z'),
        _count: { _all: 3 },
      },
    ]);

    const result = await service.listSnapshots('user-1');

    expect(result).toEqual([
      {
        id: 'snapshot-1',
        createdByAction: 'manual_snapshot',
        createdAt: new Date('2026-04-25T12:00:00Z').toISOString(),
        itemsCount: 3,
      },
    ]);
  });

  it('restoreSnapshot() throws when snapshot is missing', async () => {
    prisma.scheduleSnapshotItem.findMany.mockResolvedValueOnce([]);
    prisma.scheduleSnapshotItem.findFirst.mockResolvedValueOnce(null);

    await expect(service.restoreSnapshot('user-1', 'missing'))
      .rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('restoreSnapshot() restores entries and task statuses', async () => {
    const snapshotItem = {
      taskId: 'task-1',
      timeBlockId: null,
      entryType: 'task',
      startTime: new Date('2026-04-25T08:00:00Z'),
      endTime: new Date('2026-04-25T09:00:00Z'),
      status: 'planned',
      source: 'system',
      isLocked: false,
      snapshotGroupId: 'snapshot-1',
      snapshotCreatedAt: new Date('2026-04-25T12:00:00Z'),
    };
    prisma.scheduleSnapshotItem.findMany.mockResolvedValueOnce([snapshotItem]);
    prisma.scheduleSnapshotItem.findFirst.mockResolvedValueOnce(snapshotItem);
    prisma.scheduleEntry.deleteMany.mockResolvedValueOnce({ count: 1 });
    prisma.scheduleEntry.createMany.mockResolvedValueOnce({ count: 1 });
    prisma.task.updateMany
      .mockResolvedValueOnce({ count: 2 })
      .mockResolvedValueOnce({ count: 1 });

    const result = await service.restoreSnapshot('user-1', 'snapshot-1');

    expect(prisma.scheduleEntry.createMany).toHaveBeenCalled();
    expect(prisma.task.updateMany).toHaveBeenCalledTimes(2);
    expect(result).toEqual({
      restoredSnapshotId: 'snapshot-1',
      restoredEntries: 1,
      createdAt: new Date('2026-04-25T12:00:00Z').toISOString(),
    });
  });

  it('buildAvailabilityWindows() ignores personal blocks as hard blockers', () => {
    const windows = (service as any).buildAvailabilityWindows(
      [
        {
          id: 'tb-1',
          title: 'Personal',
          type: TimeBlockType.personal,
          color: null,
          start: new Date('2026-04-25T15:00:00Z'),
          end: new Date('2026-04-25T17:00:00Z'),
        },
      ],
      new Date('2026-04-25T08:00:00Z'),
      new Date('2026-04-25T18:00:00Z'),
    );

    expect(windows).toEqual([
      { start: new Date('2026-04-25T08:00:00Z'), end: new Date('2026-04-25T18:00:00Z') },
    ]);
  });

  it('expandBlocks() without repeatRule keeps a single intersecting block', () => {
    const blocks = (service as any).expandBlocks(
      [{
        id: 'tb-1',
        title: 'Single',
        type: TimeBlockType.work,
        color: null,
        startTime: new Date('2026-04-25T09:00:00Z'),
        endTime: new Date('2026-04-25T10:00:00Z'),
        repeatRule: null,
      }],
      new Date('2026-04-25T08:00:00Z'),
      new Date('2026-04-25T18:00:00Z'),
    );

    expect(blocks).toHaveLength(1);
  });

  it('expandBlocks() with unsupported repeatRule falls back to single occurrence', () => {
    const blocks = (service as any).expandBlocks(
      [{
        id: 'tb-1',
        title: 'Unsupported',
        type: TimeBlockType.work,
        color: null,
        startTime: new Date('2026-04-25T09:00:00Z'),
        endTime: new Date('2026-04-25T10:00:00Z'),
        repeatRule: 'FREQ=MONTHLY',
      }],
      new Date('2026-04-25T08:00:00Z'),
      new Date('2026-04-25T18:00:00Z'),
    );

    expect(blocks).toHaveLength(1);
  });

  it('normalizeIntervals() merges overlaps', () => {
    const intervals = normalizeIntervals([
      { start: new Date('2026-04-25T08:00:00Z'), end: new Date('2026-04-25T09:00:00Z') },
      { start: new Date('2026-04-25T08:30:00Z'), end: new Date('2026-04-25T10:00:00Z') },
    ]);

    expect(intervals).toEqual([
      { start: new Date('2026-04-25T08:00:00Z'), end: new Date('2026-04-25T10:00:00Z') },
    ]);
  });

  it('roundUpToSlot() rounds to next 15-minute slot', () => {
    const rounded = roundUpToSlot(new Date('2026-04-25T08:07:00Z'));
    expect(rounded).toEqual(new Date('2026-04-25T08:15:00Z'));
  });

  it('collectOverloadDays() returns only overloaded days', () => {
    const days = (service as any).collectOverloadDays([
      {
        startTime: new Date('2026-04-25T08:00:00Z'),
        endTime: new Date('2026-04-25T17:00:00Z'),
      },
      {
        startTime: new Date('2026-04-26T08:00:00Z'),
        endTime: new Date('2026-04-26T12:00:00Z'),
      },
    ]);

    expect(days).toEqual(['2026-04-25']);
  });
});
