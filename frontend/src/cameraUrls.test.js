import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

describe('cameraUrls', () => {
  it('bez trybu mock wskazuje endpointy kamery panelu', async () => {
    const { SNAP, STREAM } = await import('./cameraUrls.js');
    expect(SNAP).toBe('/camera/snapshot');
    expect(STREAM).toBe('/camera/stream');
  });

  it('w trybie mock oba adresy wskazują statyczny obrazek z public/', async () => {
    vi.stubEnv('VITE_USE_MOCKS', '1');
    vi.resetModules();
    const { SNAP, STREAM } = await import('./cameraUrls.js');
    expect(SNAP).toMatch(/mock-camera\.svg$/);
    expect(STREAM).toBe(SNAP);
  });
});
