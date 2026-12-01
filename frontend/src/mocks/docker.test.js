import { describe, expect, it } from 'vitest';
import { ApiError } from '../api.js';
import { mockRequest } from './index.js';

const list = async (key = 'nas') => (await mockRequest('GET', `/api/docker/${key}/containers`)).containers;
const byName = (cs, name) => cs.find(c => c.name === name);

describe('mocki Dockera: lista i zdarzenia', () => {
  it('kontenery: stan agenta, pola tabeli i sortowanie po projekcie i nazwie', async () => {
    const r = await mockRequest('GET', '/api/docker/nas/containers');
    expect(r.state).toEqual(expect.objectContaining({ ok: true, has_data: true }));
    expect(r.containers.length).toBeGreaterThan(4);
    const projects = r.containers.map(c => c.project);
    expect(projects).toEqual([...projects].sort((a, b) => a.localeCompare(b)));
    expect(r.containers[0]).toEqual(expect.objectContaining({ id: expect.stringMatching(/^[0-9a-f]{12}$/), cls: expect.any(String), restarts: expect.any(Number) }));
  });

  it('chronione są tylko web i db panelu, a pigułki zgadzają się ze stanem', async () => {
    const cs = await list();
    expect(byName(cs, 'servercontroller-web-1').protected).toBe(true);
    expect(byName(cs, 'servercontroller-db-1').protected).toBe(true);
    expect(byName(cs, 'nginx').protected).toBe(false);
    expect(byName(cs, 'nginx').cls).toBe('ok');
    expect(byName(cs, 'worker').cls).toBe('bad');        // pętla restartów
    expect(byName(cs, 'redis').cls).toBe('bad');         // OOM
    expect(byName(cs, 'backup').cls).toBe('gray');       // zatrzymany celowo
  });

  it('nieznany serwer to 404, a __mock.dockerDown pokazuje niedostępny agent z ostatnimi danymi', async () => {
    await expect(mockRequest('GET', '/api/docker/nie-ma/containers')).rejects.toMatchObject({ status: 404 });
    globalThis.__mock.dockerDown = true;
    try {
      const r = await mockRequest('GET', '/api/docker/nas/containers');
      expect(r.state).toEqual(expect.objectContaining({ ok: false, error: 'ConnectError', has_data: true }));
      expect(r.containers.length).toBeGreaterThan(0);
    } finally { globalThis.__mock.dockerDown = false; }
  });

  it('zdarzenia: najnowsze pierwsze, z polami ts, name, kind, detail', async () => {
    const ev = await mockRequest('GET', '/api/docker/nas/events');
    expect(ev.length).toBeGreaterThan(0);
    expect(ev[0]).toEqual(expect.objectContaining({ ts: expect.any(String), name: expect.any(String), kind: expect.any(String) }));
    const ts = ev.map(e => Date.parse(e.ts));
    expect(ts).toEqual([...ts].sort((a, b) => b - a));
  });
});

describe('mocki Dockera: akcje i logi', () => {
  it('stop zatrzymuje kontener i dopisuje zdarzenie, start uruchamia go z powrotem', async () => {
    const id = byName(await list(), 'nginx').id;
    const r = await mockRequest('POST', `/api/docker/nas/c/${id}/stop`, {});
    expect(r).toEqual({ ok: true, message: 'nginx: stop wykonane' });
    const after = byName(await list(), 'nginx');
    expect(after).toEqual(expect.objectContaining({ state: 'exited', running: false, cls: 'gray', up_since: null }));
    expect((await mockRequest('GET', '/api/docker/nas/events'))[0]).toEqual(expect.objectContaining({ name: 'nginx', kind: 'stop' }));

    await mockRequest('POST', `/api/docker/nas/c/${id}/start`, {});
    expect(byName(await list(), 'nginx')).toEqual(expect.objectContaining({ state: 'running', running: true, cls: 'ok' }));
  });

  it('restart kończy pętlę restartów i dopisuje zdarzenie restart', async () => {
    const id = byName(await list(), 'worker').id;
    await mockRequest('POST', `/api/docker/nas/c/${id}/restart`, {});
    expect(byName(await list(), 'worker')).toEqual(expect.objectContaining({ state: 'running', cls: 'ok' }));
    expect((await mockRequest('GET', '/api/docker/nas/events'))[0]).toEqual(expect.objectContaining({ name: 'worker', kind: 'restart' }));
  });

  it('kontenera panelu nie da się zatrzymać (400 z komunikatem), ale można go uruchomić', async () => {
    const id = byName(await list(), 'servercontroller-web-1').id;
    const err = await mockRequest('POST', `/api/docker/nas/c/${id}/stop`, {}).catch(e => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(400);
    expect(err.body).toEqual({ ok: false, message: expect.stringContaining('należy do panelu') });
    await expect(mockRequest('POST', `/api/docker/nas/c/${id}/start`, {})).resolves.toMatchObject({ ok: true });
  });

  it('nieznany kontener to 400 z prośbą o odświeżenie listy', async () => {
    await expect(mockRequest('POST', '/api/docker/nas/c/ffffffffffff/restart', {}))
      .rejects.toMatchObject({ status: 400, body: { ok: false, message: expect.stringContaining('odśwież listę') } });
  });

  it('logi: tekst z kilkoma liniami z nazwą kontenera', async () => {
    const id = byName(await list(), 'nginx').id;
    const { text } = await mockRequest('GET', `/api/docker/nas/c/${id}/logs?tail=200`);
    expect(text.split('\n').length).toBeGreaterThan(5);
    expect(text).toContain('nginx');
  });
});