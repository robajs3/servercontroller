import { describe, expect, it } from 'vitest';
import { mockRequest } from './index.js';

const call = (method, url, body) => mockRequest(method, url, body);
const list = async (key = 'nas') => (await call('GET', `/api/stacks/${key}`)).stacks;

describe('mocki stosów: lista i pliki', () => {
  it('lista: code 200 i stosy z polami name, path, file, bez treści plików', async () => {
    const r = await call('GET', '/api/stacks/nas');
    expect(r).toEqual(expect.objectContaining({ code: 200, error: null }));
    expect(r.stacks.map(s => s.name)).toEqual(expect.arrayContaining(['proxy', 'monitoring', 'jobs']));
    expect(r.stacks[0]).toEqual({ name: expect.any(String), path: expect.any(String), file: 'docker-compose.yml' });
  });

  it('nieznany serwer to 404, a __mock.dockerDown daje pustą listę z błędem agenta', async () => {
    await expect(call('GET', '/api/stacks/nie-ma')).rejects.toMatchObject({ status: 404 });
    globalThis.__mock.dockerDown = true;
    try {
      expect(await call('GET', '/api/stacks/nas')).toEqual({ code: null, error: 'ConnectError', stacks: [] });
    } finally { globalThis.__mock.dockerDown = false; }
  });

  it('file: compose istnieje, .env tylko dla części stosów, a nieistniejący plik ma exists=false', async () => {
    const c = await call('GET', '/api/stacks/nas/proxy/file?kind=compose');
    expect(c).toEqual(expect.objectContaining({ ok: true, kind: 'compose', exists: true, file: 'docker-compose.yml' }));
    expect(c.content).toContain('services:');
    const e = await call('GET', '/api/stacks/nas/proxy/file?kind=env');
    expect(e).toEqual(expect.objectContaining({ kind: 'env', exists: true, file: '.env' }));
    const none = await call('GET', '/api/stacks/nas/monitoring/file?kind=env');
    expect(none).toEqual({ ok: true, kind: 'env', content: '', exists: false, file: '.env' });
  });

  it('file: nieznany stos to 400 z komunikatem', async () => {
    await expect(call('GET', '/api/stacks/nas/nie-ma/file?kind=compose')).rejects.toMatchObject({ status: 400, body: { ok: false } });
  });
});

describe('mocki stosów: zapis', () => {
  it('złe hasło to 400 i plik się nie zmienia', async () => {
    await expect(call('POST', '/api/stacks/nas/monitoring/save', { kind: 'compose', content: 'services:\n  x: {}\n', password: 'zle' }))
      .rejects.toMatchObject({ status: 400, body: { ok: false, message: 'Nieprawidłowe hasło.' } });
    expect((await call('GET', '/api/stacks/nas/monitoring/file?kind=compose')).content).toContain('grafana');
  });

  it('compose bez „services:” to 422 z validation i output, plik się nie zmienia', async () => {
    await expect(call('POST', '/api/stacks/nas/monitoring/save', { kind: 'compose', content: 'abc', password: 'test' }))
      .rejects.toMatchObject({ status: 422, body: { ok: false, validation: true, output: expect.stringContaining('services') } });
    expect((await call('GET', '/api/stacks/nas/monitoring/file?kind=compose')).content).toContain('grafana');
  });

  it('zapis działa, wspomina o .bak tylko przy nadpisaniu istniejącego pliku', async () => {
    const first = await call('POST', '/api/stacks/nas/monitoring/save', { kind: 'env', content: 'A=1\r\n', password: 'test' });
    expect(first.ok).toBe(true);
    expect(first.message).not.toContain('.bak');
    const second = await call('POST', '/api/stacks/nas/monitoring/save', { kind: 'env', content: 'A=2\n', password: 'test' });
    expect(second.message).toContain('.bak');
    const r = await call('GET', '/api/stacks/nas/monitoring/file?kind=env');
    expect(r).toEqual(expect.objectContaining({ exists: true, content: 'A=2\n' }));
  });
});

describe('mocki stosów: nowy stos', () => {
  const body = (over = {}) => ({ name: 'moja-apka', content: 'services:\n  app:\n    image: nginx\n', password: 'test', ...over });

  it('zła nazwa i złe hasło to 400, zły compose to 422, a lista się nie zmienia', async () => {
    const before = (await list()).length;
    await expect(call('POST', '/api/stacks/nas/new', body({ name: 'Zła Nazwa!' }))).rejects.toMatchObject({ status: 400 });
    await expect(call('POST', '/api/stacks/nas/new', body({ password: 'zle' }))).rejects.toMatchObject({ status: 400, body: { message: 'Nieprawidłowe hasło.' } });
    await expect(call('POST', '/api/stacks/nas/new', body({ content: 'x' }))).rejects.toMatchObject({ status: 422 });
    expect((await list()).length).toBe(before);
  });

  it('utworzony stos pojawia się na liście, ma plik compose, a ta sama nazwa drugi raz to błąd', async () => {
    const r = await call('POST', '/api/stacks/nas/new', body({ name: ' Moja-Apka ' }));
    expect(r).toEqual({ ok: true, message: 'Utworzono stos „moja-apka”. Kliknij „Up”, aby go uruchomić.' });
    expect((await list()).map(s => s.name)).toContain('moja-apka');
    expect((await call('GET', '/api/stacks/nas/moja-apka/file?kind=compose')).content).toContain('nginx');
    await expect(call('POST', '/api/stacks/nas/new', body())).rejects.toMatchObject({ status: 400 });
  });
});

describe('mocki stosów: zadania', () => {
  it('run zwraca zadanie „running”, a job kończy się po dwóch odpytaniach z kodem 0', async () => {
    const { job } = await call('POST', '/api/stacks/nas/proxy/run/up', {});
    expect(job).toEqual({ id: expect.any(String), stack: 'proxy', action: 'up', status: 'running', output: '', rc: null });
    const p1 = (await call('GET', `/api/stacks/nas/job/${job.id}`)).job;
    expect(p1).toEqual(expect.objectContaining({ status: 'running', rc: null }));
    expect(p1.output).not.toBe('');
    const p2 = (await call('GET', `/api/stacks/nas/job/${job.id}`)).job;
    expect(p2).toEqual(expect.objectContaining({ status: 'done', rc: 0 }));
    expect(p2.output).toContain('proxy');
  });

  it('pull stosu „jobs” kończy się błędem (rc 1), a nieznane zadanie to 404', async () => {
    const { job } = await call('POST', '/api/stacks/nas/jobs/run/pull', {});
    await call('GET', `/api/stacks/nas/job/${job.id}`);
    const done = (await call('GET', `/api/stacks/nas/job/${job.id}`)).job;
    expect(done).toEqual(expect.objectContaining({ status: 'done', rc: 1 }));
    await expect(call('GET', '/api/stacks/nas/job/ffffffffffff')).rejects.toMatchObject({ status: 404 });
  });

  it('akcja spoza listy i nieznany stos nie przechodzą', async () => {
    await expect(call('POST', '/api/stacks/nas/proxy/run/rm', {})).rejects.toMatchObject({ status: 404 });
    await expect(call('POST', '/api/stacks/nas/nie-ma/run/up', {})).rejects.toMatchObject({ status: 400 });
  });
});
