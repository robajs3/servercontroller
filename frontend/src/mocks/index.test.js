import { describe, expect, it } from 'vitest';
import { ApiError } from '../api.js';
import { mockRequest } from './index.js';

const span = d => Date.parse(d[d.length - 1].t) - Date.parse(d[0].t);

describe('mocki wykresów', () => {
  it('ping: ok. 300 punktów {t, rtt, max, loss} dla każdego zakresu', async () => {
    for (const range of ['1h', '6h', '24h', '7d', '30d']) {
      const d = await mockRequest('GET', `/api/ping?range=${range}`);
      expect(d).toHaveLength(300);
      expect(d[0]).toEqual(expect.objectContaining({ t: expect.any(String), loss: expect.any(Number) }));
    }
  });

  it('ping: dłuższy zakres obejmuje dłuższy czas, a nieznany wraca do 1h', async () => {
    const h1 = await mockRequest('GET', '/api/ping?range=1h');
    const d1 = await mockRequest('GET', '/api/ping?range=24h');
    const x = await mockRequest('GET', '/api/ping?range=abc');
    expect(span(d1)).toBeGreaterThan(span(h1) * 20);
    expect(Math.abs(span(x) - span(h1))).toBeLessThan(1000);
  });

  it('ping: ma przerwę (brak pomiaru i 100% utraty), reszta punktów ma pomiar', async () => {
    const d = await mockRequest('GET', '/api/ping?range=6h');
    const gap = d.filter(x => x.rtt === null);
    expect(gap.length).toBeGreaterThan(0);
    expect(gap.every(x => x.max === null && x.loss === 100)).toBe(true);
    expect(d.some(x => typeof x.rtt === 'number' && x.max >= x.rtt)).toBe(true);
  });

  it('metrics: punkty {t, cpu, ram, temp}, a nieznany serwer to błąd 404', async () => {
    const d = await mockRequest('GET', '/api/metrics?server=nas&range=1h');
    expect(d).toHaveLength(300);
    expect(d.some(x => typeof x.cpu === 'number' && typeof x.ram === 'number' && typeof x.temp === 'number')).toBe(true);
    await expect(mockRequest('GET', '/api/metrics?server=nie-ma&range=1h')).rejects.toMatchObject({ status: 404 });
    await expect(mockRequest('GET', '/api/metrics?server=nie-ma&range=1h')).rejects.toBeInstanceOf(ApiError);
  });

  it('metrics: ma przerwę bez pomiarów, a serwery różnią się kształtem', async () => {
    const nas = await mockRequest('GET', '/api/metrics?server=nas&range=1h');
    const gpu = await mockRequest('GET', '/api/metrics?server=gpu&range=1h');
    expect(nas.some(x => x.cpu === null && x.ram === null && x.temp === null)).toBe(true);
    expect(nas.map(x => x.cpu)).not.toEqual(gpu.map(x => x.cpu));
  });
});