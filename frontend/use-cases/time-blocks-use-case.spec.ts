import { describe, expect, it, vi } from 'vitest';
import { TimeBlocksUseCase } from './time-blocks-use-case';

describe('TimeBlocksUseCase', () => {
  it('create() passes repeatRule through', async () => {
    const api = {
      create: async (_input: any) => ({ id: 'tb-1' }),
    };
    const createSpy = vi.spyOn(api, 'create');
    const useCase = new TimeBlocksUseCase(api as any);

    await useCase.create({
      title: 'Sleep',
      type: 'sleep',
      startTime: '2026-04-25T22:00:00.000Z',
      endTime: '2026-04-26T06:00:00.000Z',
      repeatRule: 'FREQ=DAILY',
      isFixed: true,
      isActive: true,
    });

    expect(createSpy).toHaveBeenCalledWith(expect.objectContaining({
      repeatRule: 'FREQ=DAILY',
    }));
  });

  it('update() with partial fields calls api.update only with those fields', async () => {
    const api = {
      update: async (_id: string, _input: any) => ({ id: 'tb-1', updatedAt: new Date().toISOString() }),
    };
    const updateSpy = vi.spyOn(api, 'update');
    const useCase = new TimeBlocksUseCase(api as any);

    await useCase.update('tb-1', { title: 'Updated title', isFixed: false });

    expect(updateSpy).toHaveBeenCalledWith('tb-1', { title: 'Updated title', isFixed: false });
  });
});
