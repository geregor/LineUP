import { describe, expect, it, vi } from 'vitest';
import { TasksUseCase } from './tasks-use-case';

describe('TasksUseCase', () => {
  it('list() passes cursor and limit to api.list()', async () => {
    const api = {
      list: async (_params?: any) => ({ items: [], nextCursor: null, meta: { limit: 10, total: 0 } }),
    };
    const listSpy = vi.spyOn(api, 'list');
    const useCase = new TasksUseCase(api as any);

    await useCase.list({ cursor: 'cursor-1', limit: 10 });

    expect(listSpy).toHaveBeenCalledWith({ cursor: 'cursor-1', limit: 10 });
  });

  it('create() passes all fields', async () => {
    const api = {
      create: async (_input: any) => ({ id: 'task-1' }),
    };
    const createSpy = vi.spyOn(api, 'create');
    const useCase = new TasksUseCase(api as any);
    const input = {
      title: 'Task',
      description: 'Desc',
      deadline: '2026-04-25T10:00:00.000Z',
      preferredStart: '2026-04-25T08:00:00.000Z',
      durationMin: 60,
      priority: 3,
      complexity: 2,
      isSplitAllowed: true,
    };

    await useCase.create(input);

    expect(createSpy).toHaveBeenCalledWith(input);
  });

  it("markDone() calls api.update(id, { status: 'done' })", async () => {
    const api = {
      update: async (_id: string, _input: any) => ({ id: 'task-1', status: 'done' }),
    };
    const updateSpy = vi.spyOn(api, 'update');
    const useCase = new TasksUseCase(api as any);

    await useCase.markDone('task-1');

    expect(updateSpy).toHaveBeenCalledWith('task-1', { status: 'done' });
  });
});
