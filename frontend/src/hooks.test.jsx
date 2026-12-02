import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCountdown, useMsg, useNow, usePoll } from './hooks.js';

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

const tick = ms => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });
const setHidden = v => Object.defineProperty(document, 'hidden', { configurable: true, get: () => v });
afterEach(() => setHidden(false));

describe('usePoll', () => {
  it('pierwsze pobranie ustawia dane, updatedAt i kończy ładowanie', async () => {
    const fn = vi.fn().mockResolvedValue({ a: 1 });
    const { result } = renderHook(() => usePoll(fn, [], 5000));
    expect(result.current).toMatchObject({ data: null, loading: true, updatedAt: null });
    await flush();
    expect(result.current).toMatchObject({ data: { a: 1 }, error: null, loading: false, updatedAt: Date.now() });
  });

  it('odpytuje co interwał, a karta w tle jest pomijana', async () => {
    const fn = vi.fn().mockResolvedValue(1);
    renderHook(() => usePoll(fn, [], 5000));
    await flush();
    await tick(5000);
    expect(fn).toHaveBeenCalledTimes(2);
    setHidden(true);
    await tick(10000);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('powrót na kartę odświeża od razu', async () => {
    const fn = vi.fn().mockResolvedValue(1);
    renderHook(() => usePoll(fn, [], 5000));
    await flush();
    setHidden(true);
    setHidden(false);
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('błąd zostawia stare dane i stary updatedAt, a kolejny sukces czyści błąd', async () => {
    const fn = vi.fn().mockResolvedValueOnce('stare').mockRejectedValueOnce(new Error('brak połączenia')).mockResolvedValue('nowe');
    const { result } = renderHook(() => usePoll(fn, [], 5000));
    await flush();
    const t0 = result.current.updatedAt;
    await tick(5000);
    expect(result.current).toMatchObject({ data: 'stare', error: 'brak połączenia', updatedAt: t0 });
    await tick(5000);
    expect(result.current).toMatchObject({ data: 'nowe', error: null });
    expect(result.current.updatedAt).toBeGreaterThan(t0);
  });

  it('zmiana deps pobiera dane od nowa', async () => {
    const fn = vi.fn(async () => 'x');
    const { rerender } = renderHook(({ r }) => usePoll(fn, [r], 0), { initialProps: { r: '1h' } });
    await flush();
    rerender({ r: '24h' });
    await flush();
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('spóźniona odpowiedź na starsze żądanie nie nadpisuje nowszej', async () => {
    const resolvers = [];
    const fn = vi.fn(() => new Promise(res => { resolvers.push(res); }));
    const { result } = renderHook(() => usePoll(fn, [], 0));
    await act(async () => { result.current.reload(); });
    await act(async () => { resolvers[1]('nowe'); });
    await act(async () => { resolvers[0]('stare'); });
    expect(result.current.data).toBe('nowe');
  });

  it('po odmontowaniu nie odpytuje dalej', async () => {
    const fn = vi.fn().mockResolvedValue(1);
    const { unmount } = renderHook(() => usePoll(fn, [], 5000));
    await flush();
    unmount();
    await tick(20000);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('useNow', () => {
  it('odświeża czas co podany interwał', () => {
    const { result } = renderHook(() => useNow(1000));
    const t0 = result.current;
    wait(3000);
    expect(result.current - t0).toBe(3000);
  });
});

describe('useCountdown', () => {
  it('odlicza sekundy do zera i się zatrzymuje', () => {
    const { result } = renderHook(() => useCountdown());
    expect(result.current[0]).toBe(0);
    act(() => result.current[1](5));
    expect(result.current[0]).toBe(5);
    wait(2000);
    expect(result.current[0]).toBe(3);
    wait(3000);
    expect(result.current[0]).toBe(0);
    wait(5000);
    expect(result.current[0]).toBe(0);
  });

  it('nowe start() w trakcie odliczania zaczyna od nowa', () => {
    const { result } = renderHook(() => useCountdown());
    act(() => result.current[1](10));
    wait(4000);
    act(() => result.current[1](10));
    expect(result.current[0]).toBe(10);
  });
});
