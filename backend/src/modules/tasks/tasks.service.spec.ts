import { Test } from '@nestjs/testing';
import { TasksService } from './tasks.service';
import { PrismaService } from '../prisma/prisma.service';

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

    expect(result).toEqual({ count: 1 });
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

  it('delete() with wrong userId throws NOT_FOUND', async () => {
    jest.spyOn(prisma.task, 'deleteMany').mockResolvedValueOnce({ count: 0 } as never);

    await expect(service.delete('user-2', 'task-1'))
      .rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
