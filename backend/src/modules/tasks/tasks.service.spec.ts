import { Test } from '@nestjs/testing';
import { TasksService } from './tasks.service';
import { PrismaService } from '../prisma/prisma.service';
import { EntrySource, EntryType, TaskStatus } from '@prisma/client';

describe('TasksService', () => {
  let service: TasksService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      task: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        count: jest.fn(),
        create: jest.fn(),
        updateMany: jest.fn(),
        deleteMany: jest.fn(),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      taskTag: {
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      user: {
        findUnique: jest.fn(),
      },
      timeBlock: {
        findMany: jest.fn(),
      },
      scheduleEntry: {
        findMany: jest.fn(),
        create: jest.fn(),
        deleteMany: jest.fn(),
      },
      $transaction: jest.fn(async (arg: any) => Array.isArray(arg) ? Promise.all(arg) : arg(prisma)),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        TasksService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = moduleRef.get(TasksService);
  });

  function buildTaskItem(id: string) {
    return { id, _count: { subtasks: 0 }, taskTags: [] };
  }

  it('list() without cursor returns items and null nextCursor', async () => {
    const items = [buildTaskItem('t1'), buildTaskItem('t2')];
    jest.spyOn(prisma.task, 'findMany').mockResolvedValueOnce(items as never);
    jest.spyOn(prisma.task, 'count').mockResolvedValueOnce(2 as never);

    const result = await service.list('user-1', { limit: 50 });

    expect(prisma.task.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: 'user-1', parentId: null },
      take: 51,
    }));
    expect(prisma.task.findMany).toHaveBeenCalledWith(expect.not.objectContaining({
      cursor: expect.anything(),
      skip: expect.anything(),
    }));
    expect(result.nextCursor).toBeNull();
    expect(result.total).toBe(2);
  });

  it('list() with limit 2 and 3 items returned sets nextCursor', async () => {
    const items = [buildTaskItem('t1'), buildTaskItem('t2'), buildTaskItem('t3')];
    jest.spyOn(prisma.task, 'findMany').mockResolvedValueOnce(items as never);
    jest.spyOn(prisma.task, 'count').mockResolvedValueOnce(3 as never);

    const result = await service.list('user-1', { limit: 2 });

    expect(result.items.map((i: any) => i.id)).toEqual(['t1', 't2']);
    expect(result.nextCursor).toBe('t2');
    expect(result.total).toBe(3);
  });

  it('list() with cursor passes cursor and skip', async () => {
    jest.spyOn(prisma.task, 'findMany').mockResolvedValueOnce([] as never);
    jest.spyOn(prisma.task, 'count').mockResolvedValueOnce(0 as never);

    await service.list('user-1', { limit: 10, cursor: 'cursor-1' });

    expect(prisma.task.findMany).toHaveBeenCalledWith(expect.objectContaining({
      cursor: { id: 'cursor-1' },
      skip: 1,
    }));
  });

  it('create() uses correct userId', async () => {
    const createSpy = jest.spyOn(prisma.task, 'create').mockResolvedValueOnce({ id: 'task-1' } as never);
    jest.spyOn(prisma.task, 'findUniqueOrThrow').mockResolvedValueOnce({ id: 'task-1', taskTags: [] } as never);

    await service.create('user-1', {
      title: 'Task',
      durationMin: 60,
    });

    expect(createSpy).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        userId: 'user-1',
        title: 'Task',
        durationMin: 60,
      }),
    }));
  });

  it('create() with exact actualStart creates a schedule entry immediately', async () => {
    const actualStart = new Date('2026-05-11T10:00:00.000Z');
    const createdTask = { id: 'task-1' };
    jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      timezone: 'UTC',
      preferredDayStart: new Date('1970-01-01T09:00:00.000Z'),
      preferredDayEnd: new Date('1970-01-01T20:00:00.000Z'),
    } as never);
    jest.spyOn(prisma.timeBlock, 'findMany').mockResolvedValueOnce([] as never);
    jest.spyOn(prisma.scheduleEntry, 'findMany').mockResolvedValueOnce([] as never);
    jest.spyOn(prisma.task, 'create').mockResolvedValueOnce(createdTask as never);
    jest.spyOn(prisma.scheduleEntry, 'create').mockResolvedValueOnce({ id: 'entry-1' } as never);
    jest.spyOn(prisma.task, 'findUniqueOrThrow').mockResolvedValueOnce({ ...createdTask, taskTags: [] } as never);

    await service.create('user-1', {
      title: 'Exact task',
      durationMin: 60,
      actualStart,
    });

    expect(prisma.task.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        status: TaskStatus.scheduled,
        scheduledMinutes: 60,
        actualStart,
      }),
    }));
    expect(prisma.scheduleEntry.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        userId: 'user-1',
        taskId: 'task-1',
        entryType: EntryType.task,
        source: EntrySource.manual,
        startTime: actualStart,
        endTime: new Date('2026-05-11T11:00:00.000Z'),
      }),
    }));
  });

  it('create() with exact actualStart outside work hours throws CONFLICT before creating task', async () => {
    jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      timezone: 'UTC',
      preferredDayStart: new Date('1970-01-01T09:00:00.000Z'),
      preferredDayEnd: new Date('1970-01-01T20:00:00.000Z'),
    } as never);
    jest.spyOn(prisma.timeBlock, 'findMany').mockResolvedValueOnce([] as never);
    jest.spyOn(prisma.scheduleEntry, 'findMany').mockResolvedValueOnce([] as never);

    await expect(service.create('user-1', {
      title: 'Late task',
      durationMin: 60,
      actualStart: new Date('2026-05-11T19:45:00.000Z'),
    })).rejects.toMatchObject({
      code: 'CONFLICT',
      message: 'Выбранное время не помещается в рабочие часы профиля',
    });

    expect(prisma.task.create).not.toHaveBeenCalled();
  });

  it('getById() with wrong userId throws NOT_FOUND', async () => {
    prisma.task.findMany.mockReset();
    prisma.task.count.mockReset();
    prisma.task.create.mockReset();
    prisma.task.updateMany.mockReset();
    prisma.task.deleteMany.mockReset();
    jest.spyOn(prisma.task, 'findFirst').mockResolvedValueOnce(null as never);

    await expect(service.getById('user-2', 'task-1')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('update() returns count on success', async () => {
    jest.spyOn(prisma.task, 'updateMany').mockResolvedValueOnce({ count: 1 } as never);

    const result = await service.update('user-1', 'task-1', { title: 'Updated' });

    expect(result).toEqual({ count: 1, displacedTasksCount: 0 });
  });

  it('delete() returns success on owned task', async () => {
    jest.spyOn(prisma.task, 'deleteMany').mockResolvedValueOnce({ count: 1 } as never);

    const result = await service.delete('user-1', 'task-1');

    expect(result).toEqual({ success: true });
  });

  it('update() with wrong userId throws NOT_FOUND', async () => {
    jest.spyOn(prisma.task, 'updateMany').mockResolvedValueOnce({ count: 0 } as never);

    await expect(service.update('user-2', 'task-1', { title: 'Updated' }))
      .rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('update() with exact actualStart displaces overlapping automatic task', async () => {
    const actualStart = new Date('2026-05-11T10:00:00.000Z');
    jest.spyOn(prisma.task, 'findFirst').mockResolvedValueOnce({
      id: 'task-1',
      durationMin: 60,
      actualStart: null,
      status: TaskStatus.pending,
      parentId: null,
    } as never);
    jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      timezone: 'UTC',
      preferredDayStart: new Date('1970-01-01T09:00:00.000Z'),
      preferredDayEnd: new Date('1970-01-01T20:00:00.000Z'),
    } as never);
    jest.spyOn(prisma.timeBlock, 'findMany').mockResolvedValueOnce([] as never);
    jest.spyOn(prisma.scheduleEntry, 'findMany').mockResolvedValueOnce([
      {
        id: 'entry-auto',
        taskId: 'auto-task',
        source: EntrySource.system,
        isLocked: false,
        task: { id: 'auto-task', title: 'Автоматическая задача', actualStart: null },
      },
    ] as never);
    jest.spyOn(prisma.task, 'updateMany')
      .mockResolvedValueOnce({ count: 1 } as never)
      .mockResolvedValueOnce({ count: 1 } as never);
    jest.spyOn(prisma.scheduleEntry, 'deleteMany').mockResolvedValue({ count: 1 } as never);
    jest.spyOn(prisma.scheduleEntry, 'create').mockResolvedValueOnce({ id: 'entry-manual' } as never);

    const result = await service.update('user-1', 'task-1', { actualStart, durationMin: 60 });

    expect(result.displacedTasksCount).toBe(1);
    expect(prisma.scheduleEntry.deleteMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ taskId: { in: ['auto-task'] } }),
    }));
    expect(prisma.task.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: { in: ['auto-task'] }, actualStart: null }),
      data: expect.objectContaining({ status: TaskStatus.pending, scheduledMinutes: 0 }),
    }));
  });

  it('update() with exact actualStart keeps manually fixed task protected', async () => {
    const actualStart = new Date('2026-05-11T10:00:00.000Z');
    jest.spyOn(prisma.task, 'findFirst').mockResolvedValueOnce({
      id: 'task-1',
      durationMin: 60,
      actualStart: null,
      status: TaskStatus.pending,
      parentId: null,
    } as never);
    jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      timezone: 'UTC',
      preferredDayStart: new Date('1970-01-01T09:00:00.000Z'),
      preferredDayEnd: new Date('1970-01-01T20:00:00.000Z'),
    } as never);
    jest.spyOn(prisma.timeBlock, 'findMany').mockResolvedValueOnce([] as never);
    jest.spyOn(prisma.scheduleEntry, 'findMany').mockResolvedValueOnce([
      {
        id: 'entry-manual',
        taskId: 'manual-task',
        source: EntrySource.manual,
        isLocked: false,
        task: { id: 'manual-task', title: 'Ручная задача', actualStart },
      },
    ] as never);

    await expect(service.update('user-1', 'task-1', { actualStart, durationMin: 60 }))
      .rejects.toMatchObject({
        code: 'CONFLICT',
        message: 'Выбранное время пересекается с задачей "Ручная задача"',
      });
  });

  it('delete() with wrong userId throws NOT_FOUND', async () => {
    jest.spyOn(prisma.task, 'deleteMany').mockResolvedValueOnce({ count: 0 } as never);

    await expect(service.delete('user-2', 'task-1'))
      .rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
