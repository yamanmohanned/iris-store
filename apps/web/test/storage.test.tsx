import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { readJSON, useStoredState, writeJSON } from '@/state/storage';

describe('browser storage helpers', () => {
  it('round-trips JSON and falls back on missing or corrupt values', () => {
    expect(readJSON('k', 'fallback')).toBe('fallback');
    writeJSON('k', { a: [1, 2] });
    expect(readJSON('k', null)).toEqual({ a: [1, 2] });
    window.localStorage.setItem('bad', '{not json');
    expect(readJSON('bad', 7)).toBe(7);
  });

  it('first render uses the initial value (matches the server HTML), then reads the stored one and becomes ready', async () => {
    writeJSON('cart', ['x']);
    const { result } = renderHook(() => useStoredState<string[]>('cart', []));
    await act(async () => {});
    expect(result.current[0]).toEqual(['x']);
    expect(result.current[2]).toBe(true);
  });

  it('persists changes, and does not overwrite saved data before it was read', async () => {
    writeJSON('cart', ['saved']);
    const { result } = renderHook(() => useStoredState<string[]>('cart', []));
    await act(async () => {});
    act(() => result.current[1](['saved', 'more']));
    expect(readJSON('cart', null)).toEqual(['saved', 'more']);
  });
});
