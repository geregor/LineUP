import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthStore } from '@/lib/auth-store';
import { useApiFactory } from './use-api-factory';

describe('useApiFactory', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns stable reference when accessToken is unchanged', () => {
    vi.spyOn(AuthStore, 'getAccessToken').mockReturnValue('token-a');

    const { result, rerender } = renderHook(() => useApiFactory());
    const first = result.current;
    rerender();

    expect(result.current).toBe(first);
  });

  it('returns new reference when accessToken changes', () => {
    let token = 'token-a';
    vi.spyOn(AuthStore, 'getAccessToken').mockImplementation(() => token);

    const { result, rerender } = renderHook(() => useApiFactory());
    const first = result.current;

    token = 'token-b';
    rerender();

    expect(result.current).not.toBe(first);
  });
});
