import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMsg } from './hooks.js';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const set = (r, m) => act(() => r.current[1](m));
const wait = ms => act(() => { vi.advanceTimersByTime(ms); });

describe('useMsg', () => {
  it('sukces znika sam po okMs', () => {
    const { result } = renderHook(() => useMsg(6000));
    set(result, { ok: true, message: 'Zapisano' });
    wait(5999);
    expect(result.current[0]).toEqual({ ok: true, message: 'Zapisano' });
    wait(1);
    expect(result.current[0]).toBeNull();
  });

  it('błąd zostaje, dopóki nie zostanie zamknięty', () => {
    const { result } = renderHook(() => useMsg(6000));
    set(result, { ok: false, message: 'Nieprawidłowe hasło.' });
    wait(60000);
    expect(result.current[0]).toEqual({ ok: false, message: 'Nieprawidłowe hasło.' });
    set(result, null);
    expect(result.current[0]).toBeNull();
  });

  it('wynik walidacji (bez ok) też zostaje', () => {
    const { result } = renderHook(() => useMsg(6000));
    set(result, { validation: true, output: 'błąd w linii 3' });
    wait(60000);
    expect(result.current[0]).not.toBeNull();
  });

  it('nowy komunikat restartuje odliczanie', () => {
    const { result } = renderHook(() => useMsg(6000));
    set(result, { ok: true, message: 'A' });
    wait(4000);
    set(result, { ok: true, message: 'B' });
    wait(4000);
    expect(result.current[0]).toEqual({ ok: true, message: 'B' });
    wait(2000);
    expect(result.current[0]).toBeNull();
  });
});