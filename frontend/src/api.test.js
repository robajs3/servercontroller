import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, TIMEOUT_MS, action, get, post, setCsrf, setUnauthorizedHandler } from './api.js';

// Minimalna odpowiedź fetch: status, ciało JSON (null = ciało niebędące JSON-em) i nagłówki
const res = (status, body = null, headers = {}) => ({
  ok: status >= 200 && status < 300, status,
  headers: { get: k => headers[k] ?? null },
  json: body === null ? () => Promise.reject(new SyntaxError('nie JSON')) : () => Promise.resolve(body),
});

const fetchMock = vi.fn();
const onUnauthorized = vi.fn();
const catchErr = p => p.then(() => { throw new Error('oczekiwano błędu'); }, e => e);

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  setCsrf('tok1');
  setUnauthorizedHandler(onUnauthorized);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('api: żądania', () => {
  it('GET zwraca JSON, wysyła ciasteczka sesji i nie dokłada tokenu CSRF', async () => {
    fetchMock.mockResolvedValue(res(200, { a: 1 }));
    expect(await get('/api/status')).toEqual({ a: 1 });
    const [url, opt] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/status');
    expect(opt.credentials).toBe('same-origin');
    expect(opt.headers['X-CSRFToken']).toBeUndefined();
  });

  it('POST wysyła ciało jako JSON z tokenem CSRF', async () => {
    fetchMock.mockResolvedValue(res(200, { ok: true }));
    await post('/api/actions/wake', { x: 1 });
    const [, opt] = fetchMock.mock.calls[0];
    expect(opt.method).toBe('POST');
    expect(opt.headers['X-CSRFToken']).toBe('tok1');
    expect(opt.headers['Content-Type']).toBe('application/json');
    expect(opt.body).toBe('{"x":1}');
  });

  it('błąd HTTP: komunikat z pola error, status i Retry-After', async () => {
    fetchMock.mockResolvedValue(res(429, { error: 'Zbyt wiele żądań' }, { 'Retry-After': '30' }));
    const e = await catchErr(get('/api/x'));
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ message: 'Zbyt wiele żądań', status: 429, retryAfter: 30 });
  });

  it('błąd bez JSON-a: komunikat „HTTP <status>”', async () => {
    fetchMock.mockResolvedValue(res(502));
    expect(await catchErr(get('/api/x'))).toMatchObject({ message: 'HTTP 502', status: 502 });
  });

  it('brak sieci: ApiError ze statusem 0', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await catchErr(get('/api/x'))).toMatchObject({ message: 'brak połączenia z panelem', status: 0 });
  });
});

describe('api: 401', () => {
  it('wywołuje handler wygaśnięcia sesji i rzuca błąd', async () => {
    fetchMock.mockResolvedValue(res(401, { error: 'unauthorized' }));
    expect(await catchErr(get('/api/status'))).toMatchObject({ message: 'sesja wygasła', status: 401 });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('auth: false (logowanie) nie wywołuje handlera, a błąd ma komunikat serwera', async () => {
    fetchMock.mockResolvedValue(res(401, { ok: false, message: 'Nieprawidłowe dane logowania' }));
    const e = await catchErr(post('/api/login', {}, { auth: false }));
    expect(e).toMatchObject({ message: 'Nieprawidłowe dane logowania', status: 401 });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});

describe('api: limit czasu', () => {
  it('żądanie bez odpowiedzi kończy się błędem po TIMEOUT_MS', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation((u, { signal }) => new Promise((_, rej) => {
      signal.addEventListener('abort', () => rej(new DOMException('przerwano', 'AbortError')));
    }));
    const err = catchErr(get('/api/status'));
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS - 1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await err).toMatchObject({ status: 0, message: expect.stringContaining('przekroczono czas') });
  });

  it('szybka odpowiedź nie zostawia licznika czasu', async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(res(200, {}));
    await get('/api/status');
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('api: wygasły token CSRF', () => {
  const csrf400 = () => res(400, { error: 'wygasły token sesji', csrf: true });

  it('pobiera nowy token i ponawia żądanie dokładnie raz', async () => {
    fetchMock
      .mockResolvedValueOnce(csrf400())
      .mockResolvedValueOnce(res(200, { authenticated: true, csrf: 'tok2' }))
      .mockResolvedValueOnce(res(200, { ok: true }));
    expect(await post('/api/actions/wake')).toEqual({ ok: true });
    expect(fetchMock.mock.calls.map(c => c[0])).toEqual(['/api/actions/wake', '/api/session', '/api/actions/wake']);
    expect(fetchMock.mock.calls[0][1].headers['X-CSRFToken']).toBe('tok1');
    expect(fetchMock.mock.calls[2][1].headers['X-CSRFToken']).toBe('tok2');
  });

  it('drugi błąd CSRF z rzędu nie uruchamia kolejnych ponowień', async () => {
    fetchMock
      .mockResolvedValueOnce(csrf400())
      .mockResolvedValueOnce(res(200, { csrf: 'tok2' }))
      .mockResolvedValueOnce(csrf400());
    expect(await catchErr(post('/api/actions/wake'))).toMatchObject({ status: 400 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('zwykły 400 (bez flagi csrf) nie jest ponawiany', async () => {
    fetchMock.mockResolvedValue(res(400, { error: 'Hasło wymagane' }));
    expect(await catchErr(post('/api/actions/shutdown', { password: '' }))).toMatchObject({ message: 'Hasło wymagane', status: 400 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('GET z 400 nie próbuje odświeżać tokenu', async () => {
    fetchMock.mockResolvedValue(csrf400());
    await catchErr(get('/api/status'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('gdy nie da się pobrać nowego tokenu, zwraca pierwotny błąd', async () => {
    fetchMock.mockResolvedValueOnce(csrf400()).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await catchErr(post('/api/actions/wake'))).toMatchObject({ status: 400, message: 'wygasły token sesji' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('api: odpowiedź bez JSON-a', () => {
  it('200 z ciałem niebędącym JSON-em to błąd, a nie null', async () => {
    fetchMock.mockResolvedValue(res(200));
    expect(await catchErr(get('/api/status'))).toMatchObject({ status: 200, message: expect.stringContaining('nieprawidłowa odpowiedź') });
  });

  it('204 jest poprawną, pustą odpowiedzią', async () => {
    fetchMock.mockResolvedValue(res(204));
    expect(await post('/api/x')).toBeNull();
  });
});

describe('api: action()', () => {
  it('sukces zwraca ok i komunikat serwera', async () => {
    fetchMock.mockResolvedValue(res(200, { ok: true, message: 'Wysłano' }));
    expect(await action('/api/actions/wake')).toMatchObject({ ok: true, message: 'Wysłano' });
  });

  it('błąd biznesowy (4xx z message) wraca jako {ok:false}, bez wyjątku', async () => {
    fetchMock.mockResolvedValue(res(400, { ok: false, message: 'Nieprawidłowe hasło.' }));
    expect(await action('/api/actions/shutdown', { password: 'x' })).toMatchObject({ ok: false, message: 'Nieprawidłowe hasło.' });
  });

  it('brak sieci wraca jako {ok:false, message}', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await action('/api/actions/wake')).toEqual({ ok: false, message: 'brak połączenia z panelem' });
  });
});
