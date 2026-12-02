// Klient API panelu. Token CSRF pobieramy z /api/session; wygasła sesja (401) wraca do ekranu logowania.
let csrf = '';
let onUnauthorized = () => {};

export const setCsrf = t => { csrf = t || ''; };
export const setUnauthorizedHandler = fn => { onUnauthorized = fn; };

export class ApiError extends Error {
  constructor(message, status, body, retryAfter) { super(message); this.status = status; this.body = body; this.retryAfter = retryAfter; }
}

export const TIMEOUT_MS = 15000;   // dłużej niż to karta wisiałaby na "…" (np. zerwane połączenie przez Funnel)

// Jedno żądanie z limitem czasu. Zwraca {r, j}: odpowiedź i jej JSON (null, gdy ciało nie jest JSON-em).
async function send(method, url, body) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET') headers['X-CSRFToken'] = csrf;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(url, { method, headers, credentials: 'same-origin', signal: ctl.signal, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => null);
    if (ctl.signal.aborted) throw new Error('timeout');
    return { r, j };
  } catch {
    throw new ApiError(ctl.signal.aborted ? 'panel nie odpowiada (przekroczono czas oczekiwania)' : 'brak połączenia z panelem', 0);
  } finally {
    clearTimeout(timer);
  }
}

// Nowy token CSRF z /api/session; true, gdy go dostaliśmy
async function refreshCsrf() {
  try {
    const { r, j } = await send('GET', '/api/session');
    if (!r.ok || !j || !j.csrf) return false;
    csrf = j.csrf;
    return true;
  } catch { return false; }
}

export async function request(method, url, body, { auth = true } = {}) {
  // Tryb mock (npm run dev:mock): zamiast fetch odpowiada src/mocks. W buildzie produkcyjnym ten blok znika.
  if (import.meta.env.VITE_USE_MOCKS === '1') {
    const { mockRequest } = await import('./mocks/index.js');
    return mockRequest(method, url, body);
  }
  let { r, j } = await send(method, url, body);
  // Wygasły token CSRF: serwer odrzuca żądanie przed wykonaniem akcji (flaga csrf), więc jedno ponowienie z nowym tokenem jest bezpieczne
  if (r.status === 400 && j && j.csrf === true && method !== 'GET' && await refreshCsrf()) ({ r, j } = await send(method, url, body));
  if (r.status === 401 && auth) { onUnauthorized(); throw new ApiError('sesja wygasła', 401, j); }
  if (!r.ok) {
    const retryAfter = Number(r.headers.get('Retry-After')) || undefined;   // sekundy; serwer wysyła go przy 429
    throw new ApiError((j && (j.error || j.message)) || 'HTTP ' + r.status, r.status, j, retryAfter);
  }
  // 200 bez JSON-a (np. strona błędu z proxy) to nie sukces: komponenty oczekują obiektu
  if (j === null && r.status !== 204) throw new ApiError('nieprawidłowa odpowiedź panelu (HTTP ' + r.status + ')', r.status, null);
  return j;
}

export const get = url => request('GET', url);
export const post = (url, body = {}, opts) => request('POST', url, body, opts);

// Akcje zwracające {ok, message}: błędy biznesowe (4xx z message) nie rzucają, tylko wracają jako {ok:false}.
export async function action(url, body = {}) {
  try {
    const j = await post(url, body);
    return { ok: j.ok !== false, message: j.message, ...j };
  } catch (e) {
    if (e instanceof ApiError && e.body && typeof e.body === 'object' && ('message' in e.body || e.body.validation)) {
      return { ok: false, ...e.body };
    }
    return { ok: false, message: e.message };
  }
}

export const qs = o => new URLSearchParams(o).toString();