import { describe, expect, it } from 'vitest';
import { mockRequest } from './index.js';

const call = (method, url, body) => mockRequest(method, url, body);
const page = () => call('GET', '/api/notifications');
const settings = (over = {}) => ({
  enabled: true, main_down: false, agent_down: true, containers: true, resolved: false,
  cpu: 70, ram: 85, disk: 90, temp: 75, hold_min: 5, ...over,
});

describe('mocki powiadomień: dane strony', () => {
  it('GET: brak kluczy VAPID, domyślne ustawienia, limity, urządzenia, aktywne alerty i historia od najnowszej', async () => {
    const r = await page();
    expect(r.configured).toBe(false);
    expect(r.settings).toEqual({ enabled: true, main_down: true, agent_down: true, containers: true, resolved: true, cpu: 90, ram: 90, disk: 90, temp: 80, hold_min: 3 });
    expect(r.limits).toEqual({ cpu: [0, 100], ram: [0, 100], disk: [0, 100], temp: [0, 150], hold_min: [1, 60] });
    expect(r.subs.length).toBeGreaterThan(1);
    expect(r.subs[0]).toEqual({ id: expect.any(Number), device: expect.any(String), created: expect.any(String), last_ok: expect.any(String) });
    expect(r.subs.some(s => s.last_ok === null)).toBe(true);     // urządzenie bez udanej dostawy
    expect(r.active[0]).toEqual({ since: expect.any(String), title: expect.any(String), detail: expect.any(String) });
    const ts = r.events.map(e => Date.parse(e.ts));
    expect(ts).toEqual([...ts].sort((a, b) => b - a));
    expect(new Set(r.events.map(e => e.kind))).toEqual(new Set(['fire', 'resolve']));
  });

  it('push/key: serwer zgłasza brak kluczy VAPID', async () => {
    expect(await call('GET', '/api/push/key')).toEqual({ configured: false, key: null });
  });
});

describe('mocki powiadomień: ustawienia', () => {
  it('zapis zwraca komunikat i nowe ustawienia, a kolejny GET je pokazuje', async () => {
    const r = await call('POST', '/api/notifications/settings', settings());
    expect(r).toEqual({ ok: true, message: 'Zapisano ustawienia alertów.', settings: settings() });
    expect((await page()).settings).toEqual(settings());
  });

  it('flagi są włączone tylko dla true, a brakujące dostają false', async () => {
    const { settings: s } = await call('POST', '/api/notifications/settings', { ...settings({ cpu: 60 }), enabled: 'tak', containers: undefined });
    expect(s).toEqual(expect.objectContaining({ enabled: false, containers: false, agent_down: true, cpu: 60 }));
    await call('POST', '/api/notifications/settings', settings());
  });

  it('błędne progi to 400 z listą błędów, a zapisane ustawienia się nie zmieniają', async () => {
    const bad = settings({ cpu: null, ram: 101, hold_min: 0, disk: true, temp: '75' });
    const err = await call('POST', '/api/notifications/settings', bad).catch(e => e);
    expect(err).toMatchObject({ status: 400 });
    for (const part of ['cpu: podaj liczbę całkowitą', 'ram: dozwolony zakres 0–100', 'hold_min: dozwolony zakres 1–60', 'disk: podaj liczbę całkowitą', 'temp: podaj liczbę całkowitą']) {
      expect(err.message).toContain(part);
    }
    expect(err.message.startsWith('Nie zapisano: ')).toBe(true);
    expect((await page()).settings).toEqual(settings());
  });

  it('0 jest dozwolone dla progów, które można wyłączyć, ale nie dla czasu utrzymania', async () => {
    const ok = await call('POST', '/api/notifications/settings', settings({ cpu: 0, temp: 0 }));
    expect(ok.settings).toEqual(expect.objectContaining({ cpu: 0, temp: 0 }));
    await expect(call('POST', '/api/notifications/settings', settings({ hold_min: 0 }))).rejects.toMatchObject({ status: 400 });
    await call('POST', '/api/notifications/settings', settings());
  });
});

describe('mocki powiadomień: usuwanie urządzeń', () => {
  it('push/delete usuwa tylko wskazane urządzenie', async () => {
    const before = (await page()).subs;
    const victim = before[1];
    expect(await call('POST', '/api/push/delete', { id: victim.id })).toEqual({ ok: true });
    const after = (await page()).subs;
    expect(after.map(s => s.id)).toEqual(before.filter(s => s.id !== victim.id).map(s => s.id));
  });

  it('ponowne usunięcie, nieznane id i id niebędące liczbą całkowitą to 404, a lista się nie zmienia', async () => {
    const before = (await page()).subs;
    await expect(call('POST', '/api/push/delete', { id: before[0].id + 1000 })).rejects.toMatchObject({ status: 404 });
    await expect(call('POST', '/api/push/delete', { id: String(before[0].id) })).rejects.toMatchObject({ status: 404 });
    await expect(call('POST', '/api/push/delete', {})).rejects.toMatchObject({ status: 404 });
    await call('POST', '/api/push/delete', { id: before[0].id });
    await expect(call('POST', '/api/push/delete', { id: before[0].id })).rejects.toMatchObject({ status: 404 });
    expect((await page()).subs.length).toBe(before.length - 1);
  });
});
