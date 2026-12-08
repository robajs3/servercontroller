// Mocki API: praca nad frontem bez backendu. Włączane przez VITE_USE_MOCKS=1 (npm run dev:mock).
// W konsoli przeglądarki: __mock.fail = true (błąd sieci), __mock.stale = true (brak pomiarów),
// __mock.dockerDown = true (agent Dockera niedostępny: kontenery z ostatnich znanych danych, lista stosów pusta z błędem).
// Mockowane endpointy: session, login, logout, status, servers/<key>, actions/wake|shutdown, docker/timeline, ping, metrics,
// docker/<key>/containers|events, akcje kontenerów (start/stop/restart) i logi,
// stacks/<key> (lista, file, save, new, run, job; hasło do zapisu i nowego stosu: test).
// notifications (+settings), push/delete oraz push/key (zawsze „brak kluczy VAPID”: włączenie push w trybie mock nie działa).
// Kamera: <img> nie przechodzi przez mockRequest, więc adresy obrazów w trybie mock wskazują public/mock-camera.svg (cameraUrls.js).
import { ApiError } from '../api.js';

const ctl = (globalThis.__mock = { fail: false, stale: false, dockerDown: false });
const delay = ms => new Promise(r => setTimeout(r, ms));
const rnd = (a, b) => a + Math.random() * (b - a);
const GB = 1024 ** 3;

let state = 'ONLINE';                        // ONLINE | OFFLINE | BOOTING | SHUTTING_DOWN
let since = new Date().toISOString();
const setState = s => { state = s; since = new Date().toISOString(); };

let loggedIn = true;
let tries = [];                              // czasy prób logowania (do symulacji limitu 429)
const SESSION = {
  authenticated: true, csrf: 'mock', user: 'demo', main_name: 'Serwer główny (mock)',
  camera_enabled: true, camera_max_seconds: 60,
  agents: [{ key: 'nas', name: 'NAS' }, { key: 'gpu', name: 'Serwer GPU' }],
};

function status() {
  const up = state === 'ONLINE';
  return {
    stale: ctl.stale, host: '192.168.1.10', state, since,
    icmp_ok: up, icmp_ms: up ? rnd(0.5, 2) : null,
    tcp_ok: up, tcp_ms: up ? rnd(1, 3) : null,
  };
}

function server(key) {
  const agent = SESSION.agents.find(a => a.key === key);
  if (!agent) throw new ApiError('nieznany serwer', 404);
  return {
    name: agent.name,
    state: {
      ok: true, last_ok: new Date().toISOString(), error: null,
      data: {
        hostname: key, os: 'Debian 12', uptime: 3 * 86400 + 4000,
        cpu: { model: 'Intel Core i5-12400', cores: 6, threads: 12, freq_mhz: 2500, percent: rnd(5, 60), load: [0.4, 0.5, 0.6] },
        mem: { percent: rnd(30, 70), used: 10 * GB, total: 32 * GB, swap_total: 4 * GB, swap_used: 0.2 * GB },
        disks: [{ mount: '/', percent: 41, used: 200 * GB, total: 500 * GB, fstype: 'ext4' }],
        gpus: key === 'gpu' ? [{ name: 'RTX 3060', util: rnd(0, 90), mem_used: 4 * GB, mem_total: 12 * GB, temp: rnd(40, 75) }] : [],
        temp_max: rnd(40, 70), temps: [{ label: 'CPU', current: rnd(40, 70) }],
        rates: { rx: rnd(1e4, 5e6), tx: rnd(1e4, 2e6) },
      },
    },
  };
}

function wake() {
  if (state === 'ONLINE') return { ok: false, message: 'Serwer już działa.' };
  setState('BOOTING');
  setTimeout(() => setState('ONLINE'), 5000);
  return { ok: true, message: 'Wysłano magic packet. Czekam na start serwera…' };
}

function shutdown(body) {
  if (!body || body.password !== 'test') return { ok: false, message: 'Nieprawidłowe hasło.' };
  setState('SHUTTING_DOWN');
  setTimeout(() => setState('OFFLINE'), 4000);
  return { ok: true, message: 'Wysłano polecenie wyłączenia.' };
}

// Logowanie: demo / test / 123456. Po 5 próbach w 20 s serwer odpowiada 429 z Retry-After
function login(body) {
  const now = Date.now();
  tries = tries.filter(t => now - t < 20000);
  if (tries.length >= 5) throw new ApiError('Zbyt wiele żądań, spróbuj za chwilę.', 429, null, Math.ceil((tries[0] + 20000 - now) / 1000));
  tries.push(now);
  if (body && body.username === 'demo' && body.password === 'test' && body.code === '123456') { loggedIn = true; return { ok: true }; }
  throw new ApiError('Nieprawidłowe dane logowania lub konto jest tymczasowo zablokowane', 401, { ok: false });
}

// Oś czasu kontenerów: kilka odcinków stanu i znaczników, żeby było co klikać
function timeline(range) {
  const hours = { '6h': 6, '24h': 24, '7d': 168, '30d': 720 }[range] || 24;
  const to = Date.now(), from = to - hours * 3600e3;
  const at = f => new Date(from + f * hours * 3600e3).toISOString();
  return {
    from: new Date(from).toISOString(), to: new Date(to).toISOString(),
    rows: [
      { name: 'nginx', segs: [[at(0), at(1), 'up']], marks: [] },
      { name: 'postgres', segs: [[at(0), at(.4), 'up'], [at(.4), at(.46), 'crashed'], [at(.46), at(1), 'up']], marks: [[at(.46), 'restart']] },
      { name: 'worker', segs: [[at(0), at(.3), 'stopped'], [at(.3), at(1), 'up']], marks: [[at(.3), 'oom']] },
    ],
  };
}

// ---- Wykresy: ping i metryki ----
// Backend zwraca ok. 300 punktów niezależnie od zakresu, więc mock robi tak samo.
const RANGE_H = { '1h': 1, '6h': 6, '24h': 24, '7d': 168, '30d': 720 };
const POINTS = 300;
const GAP = [180, 192];                        // numery punktów (mod POINTS) bez pomiaru: przerwa na wykresie
// Deterministyczny „szum” z numeru kubełka: kolejne odpytania dają ten sam kształt wykresu, który tylko się przesuwa.
const hash = i => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };
const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d;

function series(range, fn) {
  const step = (RANGE_H[range] || 1) * 3600e3 / POINTS;
  const end = Math.floor(Date.now() / step) * step;
  return Array.from({ length: POINTS }, (_, k) => {
    const ts = end - (POINTS - 1 - k) * step;
    const i = Math.round(ts / step);
    const n = i % POINTS;
    return fn(new Date(ts).toISOString(), i, n >= GAP[0] && n < GAP[1], ts);
  });
}

// Ping: gdy serwer jest wyłączony (po „since”), punkty nie mają pomiaru, a utrata wynosi 100%
function ping(range) {
  return series(range, (t, i, gap, ts) => {
    if (gap || (state !== 'ONLINE' && ts >= Date.parse(since))) return { t, rtt: null, max: null, loss: 100 };
    const rtt = 0.8 + 0.6 * hash(i) + 0.3 * Math.sin(i / 20);
    return {
      t, rtt: round(rtt, 2), max: round(rtt * (1.5 + 2 * hash(i + 3)), 2),
      loss: hash(i + 7) > 0.97 ? round(hash(i + 9) * 40, 1) : 0,
    };
  });
}

function metrics(key, range) {
  const agent = SESSION.agents.find(a => a.key === key);
  if (!agent) throw new ApiError('nieznany serwer', 404);
  const off = key === 'gpu' ? 1000 : 0;           // inny kształt wykresu dla każdego serwera
  return series(range, (t, j, gap) => {
    if (gap) return { t, cpu: null, ram: null, temp: null };
    const i = j + off, wave = 0.5 + 0.5 * Math.sin(i / 15);
    return {
      t, cpu: round(15 + 30 * wave + 10 * hash(i), 1),
      ram: round(45 + 10 * Math.sin(i / 80) + 3 * hash(i + 4), 1),
      temp: round(45 + 15 * wave + 3 * hash(i + 5), 1),
    };
  });
}

// ---- Docker: kontenery, zdarzenia, akcje, logi ----
// Stan żyje w pamięci, więc Start/Stop/Restart naprawdę zmieniają listę i dopisują zdarzenia.
const MB = 1024 ** 2;
const ago = min => new Date(Date.now() - min * 60e3).toISOString();

function ctr(id, name, project, service, image, state, over = {}) {
  const running = ['running', 'restarting', 'paused'].includes(state);
  return {
    id, name, project, service, image, ports: [], state, running, health: null,
    started_at: ago(over.upMin ?? 60), finished_at: running ? null : ago(over.downMin ?? 30),
    exit_code: 0, oom: false, restarts: 0,
    ...(running ? { cpu: 1, mem: 100 * MB } : {}),
    ...over,
  };
}

const seedContainers = () => ({
  nas: [
    ctr('a1b2c3d4e5f6', 'servercontroller-web-1', 'servercontroller', 'web', 'servercontroller-web', 'running', { ports: ['8000:8000'], cpu: 1.4, mem: 182 * MB, upMin: 4320 }),
    ctr('b2c3d4e5f6a1', 'servercontroller-db-1', 'servercontroller', 'db', 'postgres:16', 'running', { cpu: 0.6, mem: 96 * MB, upMin: 4320 }),
    ctr('c3d4e5f6a1b2', 'nginx', 'proxy', 'nginx', 'nginx:alpine', 'running', { ports: ['80:80', '443:443'], cpu: 0.2, mem: 14 * MB, upMin: 1500 }),
    ctr('f6a1b2c3d4e5', 'grafana', 'monitoring', 'grafana', 'grafana/grafana', 'running', { ports: ['3000:3000'], health: 'healthy', cpu: 2.1, mem: 240 * MB, upMin: 900 }),
    ctr('d4e5f6a1b2c3', 'worker', 'jobs', 'worker', 'jobs-worker', 'restarting', { exit_code: 1, restarts: 14, upMin: 1 }),
    ctr('e5f6a1b2c3d4', 'backup', 'jobs', 'backup', 'jobs-backup', 'exited', { downMin: 180 }),
    ctr('0a1b2c3d4e5f', 'redis', 'jobs', 'redis', 'redis:7', 'exited', { exit_code: 137, oom: true, restarts: 3, downMin: 40 }),
  ],
  gpu: [
    ctr('1a2b3c4d5e6f', 'ollama', 'ai', 'ollama', 'ollama/ollama', 'running', { ports: ['11434:11434'], cpu: 8.5, mem: 4200 * MB, upMin: 600 }),
    ctr('2b3c4d5e6f1a', 'comfyui', 'ai', 'comfyui', 'comfyui', 'exited', { downMin: 300 }),
  ],
});
const seedEvents = () => ({
  nas: [
    { ts: ago(5), name: 'worker', kind: 'restart', detail: 'pętla restartów (14)' },
    { ts: ago(40), name: 'redis', kind: 'crash', detail: 'OOM (brak pamięci)' },
    { ts: ago(180), name: 'backup', kind: 'stop', detail: 'kod wyjścia 0' },
    { ts: ago(900), name: 'grafana', kind: 'healthy', detail: null },
  ],
  gpu: [{ ts: ago(300), name: 'comfyui', kind: 'stop', detail: 'kod wyjścia 0' }],
});
let containers = seedContainers();
let events = seedEvents();

const PROTECTED_PROJECTS = ['servercontroller'], PROTECTED_SERVICES = ['web', 'db'];
const isProtected = c => PROTECTED_PROJECTS.includes(c.project) && ['running', 'paused'].includes(c.state) && PROTECTED_SERVICES.includes(c.service);
// Pigułka stanu: kody wyjścia 0/137/143 to zatrzymanie celowe, inne (albo OOM) to awaria
const pillClass = c => c.state === 'paused' ? 'warn'
  : c.state === 'running' ? 'ok'
    : c.state === 'restarting' || c.oom || ![0, 137, 143].includes(c.exit_code) ? 'bad' : 'gray';

function dockerAgent(key) {
  if (!containers[key]) throw new ApiError('nieznany serwer', 404);
  return key;
}

function dockerContainers(key) {
  const list = containers[dockerAgent(key)].map(c => ({
    ...c, protected: isProtected(c), cls: pillClass(c), up_since: c.running ? c.started_at : null,
  }));
  list.sort((a, b) => (a.project || '~').localeCompare(b.project || '~') || a.name.localeCompare(b.name));
  return {
    state: { ok: !ctl.dockerDown, error: ctl.dockerDown ? 'ConnectError' : null, checked: new Date().toISOString(), has_data: true },
    containers: list,
  };
}

const dockerEvents = key => events[dockerAgent(key)].slice(0, 40);

// Błędy akcji wracają jak w backendzie: 400 z {ok:false, message}
function dockerAction(key, id, act) {
  const c = containers[dockerAgent(key)].find(x => x.id === id);
  const fail = message => { throw new ApiError(message, 400, { ok: false, message }); };
  if (!c) fail('Nie znaleziono kontenera, odśwież listę.');
  if (act !== 'start' && isProtected(c)) fail(`${c.name} należy do panelu: zatrzymanie z panelu jest zablokowane.`);
  if (act === 'stop') {
    Object.assign(c, { state: 'exited', running: false, exit_code: 0, oom: false, finished_at: ago(0) });
    delete c.cpu; delete c.mem;
  } else {
    Object.assign(c, { state: 'running', running: true, started_at: ago(0), cpu: 0.5, mem: 60 * MB });
  }
  events[key].unshift({ ts: ago(0), name: c.name, kind: act === 'stop' ? 'stop' : act === 'start' ? 'up' : 'restart', detail: act === 'stop' ? 'kod wyjścia 0' : null });
  return { ok: true, message: `${c.name}: ${act} wykonane` };
}

function dockerLogs(key, id) {
  const c = containers[dockerAgent(key)].find(x => x.id === id);
  if (!c) return { text: 'Błąd agenta: 404' };
  const text = Array.from({ length: 12 }, (_, i) => `${ago(12 - i)} ${c.name}: ${i % 4 === 3 ? 'WARN powolne zapytanie' : 'INFO obsłużono żądanie'}`).join('\n');
  return { text };
}

// ---- Stosy docker compose: lista, pliki, zapis, nowy stos, zadania ----
// Stan w pamięci: zapis pliku i nowy stos widać od razu na liście. Zadanie (up/down/pull/restart) kończy się po 2 odpytaniach.
const seedStacks = () => ({
  nas: [
    { name: 'proxy', path: '/srv/stacks/proxy', file: 'docker-compose.yml', files: {
      compose: 'services:\n  nginx:\n    image: nginx:alpine\n    restart: unless-stopped\n    ports:\n      - "80:80"\n      - "443:443"\n',
      env: 'TZ=Europe/Warsaw\n' } },
    { name: 'monitoring', path: '/srv/stacks/monitoring', file: 'docker-compose.yml', files: {
      compose: 'services:\n  grafana:\n    image: grafana/grafana\n    ports:\n      - "3000:3000"\n', env: null } },
    // pull tego stosu kończy się błędem, żeby było widać czerwony wynik zadania
    { name: 'jobs', path: '/srv/stacks/jobs', file: 'docker-compose.yml', files: {
      compose: 'services:\n  worker:\n    image: jobs-worker\n  redis:\n    image: redis:7\n', env: null } },
  ],
  gpu: [
    { name: 'ai', path: '/srv/stacks/ai', file: 'docker-compose.yml', files: {
      compose: 'services:\n  ollama:\n    image: ollama/ollama\n    ports:\n      - "11434:11434"\n', env: null } },
  ],
});
let stacks = seedStacks();
const stackJobs = {};
let jobSeq = 0;

const stackFail = (message, status = 400) => { throw new ApiError(message, status, { ok: false, message }); };
const stackPwOk = body => !!body && body.password === 'test';
const stackFile = kind => (kind === 'env' ? '.env' : 'docker-compose.yml');

function stackAgent(key) {
  if (!stacks[key]) throw new ApiError('nieznany serwer', 404);
  return stacks[key];
}
function findStack(key, name, prefix) {
  const s = stackAgent(key).find(x => x.name === name);
  if (!s) stackFail(`${prefix}: 404`);
  return s;
}
// Backend odpowiada 422 z {ok:false, validation:true, output}, gdy `docker compose config` odrzuci plik
function stackValidate(kind, content) {
  if (kind === 'compose' && !/^services:/m.test(String(content))) {
    throw new ApiError('Plik odrzucony', 422, { ok: false, validation: true, output: 'docker compose config: brak sekcji „services”' });
  }
}

function stacksList(key) {
  if (ctl.dockerDown) return { code: null, error: 'ConnectError', stacks: [] };
  return { code: 200, error: null, stacks: stackAgent(key).map(({ name, path, file }) => ({ name, path, file })) };
}

function stackRead(key, name, kind) {
  const k = kind === 'env' ? 'env' : 'compose';
  const s = findStack(key, name, 'Nie udało się wczytać pliku');
  return { ok: true, kind: k, content: s.files[k] ?? '', exists: s.files[k] != null, file: stackFile(k) };
}

function stackSave(key, name, body) {
  const kind = body && body.kind === 'env' ? 'env' : 'compose';
  const s = findStack(key, name, 'Błąd zapisu');
  if (!stackPwOk(body)) stackFail('Nieprawidłowe hasło.');
  stackValidate(kind, body.content);
  const backup = s.files[kind] != null;
  s.files[kind] = String(body.content ?? '').replace(/\r\n/g, '\n');
  return { ok: true, message: 'Zapisano.' + (backup ? ' Kopia poprzedniej wersji zapisana (.bak).' : '') + ' Użyj „Up”, aby zastosować zmiany.' };
}

function stackNew(key, body) {
  const list = stackAgent(key);
  const name = String((body && body.name) || '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{0,40}$/.test(name)) stackFail('Nazwa: małe litery, cyfry, - i _ (max 41 znaków).');
  if (!stackPwOk(body)) stackFail('Nieprawidłowe hasło.');
  stackValidate('compose', body.content);
  if (list.some(s => s.name === name)) stackFail('Błąd: stos o takiej nazwie już istnieje');
  list.push({ name, path: `/srv/stacks/${name}`, file: 'docker-compose.yml', files: { compose: String(body.content).replace(/\r\n/g, '\n'), env: null } });
  return { ok: true, message: `Utworzono stos „${name}”. Kliknij „Up”, aby go uruchomić.` };
}

const JOB_OUTPUT = {
  up: s => [`[+] Running 2/2`, ` ✔ Container ${s}-app-1  Started`],
  down: s => [`[+] Running 2/2`, ` ✔ Container ${s}-app-1  Removed`],
  restart: s => [`[+] Running 2/2`, ` ✔ Container ${s}-app-1  Started`],
  pull: s => [`[+] Pulling 1/1`, ` ✔ ${s}-app  Pulled`],
};
function stackRun(key, name, act) {
  const s = findStack(key, name, 'Błąd');
  const id = (++jobSeq).toString(16).padStart(12, '0');
  stackJobs[id] = { id, stack: s.name, action: act, polls: 0 };
  return { ok: true, job: { id, stack: s.name, action: act, status: 'running', output: '', rc: null } };
}
function stackJob(key, id) {
  stackAgent(key);
  const j = stackJobs[id];
  if (!j) stackFail('Nie znaleziono zadania (404)', 404);
  j.polls += 1;
  const lines = JOB_OUTPUT[j.action](j.stack);
  if (j.polls < 2) return { ok: true, job: { id, stack: j.stack, action: j.action, status: 'running', output: lines[0], rc: null } };
  const failed = j.stack === 'jobs' && j.action === 'pull';
  const output = failed ? `${lines[0]}\n ✘ ${j.stack}-app  pull access denied` : lines.join('\n');
  return { ok: true, job: { id, stack: j.stack, action: j.action, status: 'done', output, rc: failed ? 1 : 0 } };
}

// ---- Powiadomienia: ustawienia alertów, urządzenia push, historia ----
// Włączenie push w przeglądarce wymaga prawdziwych kluczy VAPID, więc mock zgłasza ich brak (configured: false).
const NOTIF_DEFAULTS = { enabled: true, main_down: true, agent_down: true, containers: true, resolved: true, cpu: 90, ram: 90, disk: 90, temp: 80, hold_min: 3 };
const NOTIF_FLAGS = ['enabled', 'main_down', 'agent_down', 'containers', 'resolved'];
const NOTIF_LIMITS = { cpu: [0, 100], ram: [0, 100], disk: [0, 100], temp: [0, 150], hold_min: [1, 60] };
let notifSettings = { ...NOTIF_DEFAULTS };
let pushSubs = [
  { id: 1, device: 'Chrome, Windows', created: ago(30 * 1440), last_ok: ago(12) },
  { id: 2, device: 'Safari, iPhone', created: ago(9 * 1440), last_ok: ago(95) },
  { id: 3, device: 'Firefox, Android', created: ago(2 * 1440), last_ok: null },
];
// Zgodne z kontenerami z mocka Dockera: worker w pętli restartów, redis po OOM
const notifActive = [{ since: ago(5), title: 'Kontener worker w pętli restartów (NAS)', detail: '14 restartów, kod wyjścia 1' }];
const notifEvents = [
  { ts: ago(5), kind: 'fire', title: 'Kontener worker w pętli restartów (NAS)', detail: '14 restartów, kod wyjścia 1' },
  { ts: ago(40), kind: 'fire', title: 'Kontener redis padł (NAS)', detail: 'OOM (brak pamięci)' },
  { ts: ago(130), kind: 'resolve', title: 'CPU serwera GPU wróciło do normy', detail: '41%' },
  { ts: ago(190), kind: 'fire', title: 'CPU serwera GPU powyżej progu', detail: '93% przez 3 min' },
];

const notifications = () => ({ configured: false, settings: notifSettings, limits: NOTIF_LIMITS, subs: pushSubs, active: notifActive, events: notifEvents });

// Walidacja jak w backendzie: flagi tylko dla true, progi to liczby całkowite z zakresu, błędy zbiorczo w jednym 400
function notifSave(body) {
  const j = body || {}, errors = [], cfg = {};
  for (const k of NOTIF_FLAGS) cfg[k] = j[k] === true;
  for (const [k, [lo, hi]] of Object.entries(NOTIF_LIMITS)) {
    if (!Number.isInteger(j[k])) errors.push(`${k}: podaj liczbę całkowitą`);
    else if (j[k] < lo || j[k] > hi) errors.push(`${k}: dozwolony zakres ${lo}–${hi}`);
    else cfg[k] = j[k];
  }
  if (errors.length) {
    const error = 'Nie zapisano: ' + errors.join('; ');
    throw new ApiError(error, 400, { error });
  }
  notifSettings = cfg;
  return { ok: true, message: 'Zapisano ustawienia alertów.', settings: notifSettings };
}

function pushDelete(body) {
  const id = body && body.id;
  const i = Number.isInteger(id) ? pushSubs.findIndex(s => s.id === id) : -1;
  if (i < 0) throw new ApiError('Nie znaleziono urządzenia', 404, { error: 'Nie znaleziono urządzenia' });
  pushSubs.splice(i, 1);
  return { ok: true };
}

// [metoda, wzorzec ścieżki, handler(parametr, body, query, dopasowanie)]
const routes = [
  ['GET', /^\/api\/docker\/timeline$/, (_, __, q) => timeline(q.get('range'))],
  ['GET', /^\/api\/docker\/([^/]+)\/containers$/, key => dockerContainers(key)],
  ['GET', /^\/api\/docker\/([^/]+)\/events$/, key => dockerEvents(key)],
  ['POST', /^\/api\/docker\/([^/]+)\/c\/([0-9a-f]{12})\/(start|stop|restart)$/, (_, __, ___, m) => dockerAction(m[1], m[2], m[3])],
  ['GET', /^\/api\/docker\/([^/]+)\/c\/([0-9a-f]{12})\/logs$/, (_, __, ___, m) => dockerLogs(m[1], m[2])],
  ['GET', /^\/api\/stacks\/([^/]+)$/, key => stacksList(key)],
  ['GET', /^\/api\/stacks\/([^/]+)\/([^/]+)\/file$/, (_, __, q, m) => stackRead(m[1], m[2], q.get('kind'))],
  ['POST', /^\/api\/stacks\/([^/]+)\/([^/]+)\/save$/, (_, body, __, m) => stackSave(m[1], m[2], body)],
  ['POST', /^\/api\/stacks\/([^/]+)\/new$/, (key, body) => stackNew(key, body)],
  ['POST', /^\/api\/stacks\/([^/]+)\/([^/]+)\/run\/(up|down|pull|restart)$/, (_, __, ___, m) => stackRun(m[1], m[2], m[3])],
  ['GET', /^\/api\/stacks\/([^/]+)\/job\/([^/]+)$/, (_, __, ___, m) => stackJob(m[1], m[2])],
  ['GET', /^\/api\/notifications$/, () => notifications()],
  ['POST', /^\/api\/notifications\/settings$/, (_, body) => notifSave(body)],
  ['GET', /^\/api\/push\/key$/, () => ({ configured: false, key: null })],
  ['POST', /^\/api\/push\/delete$/, (_, body) => pushDelete(body)],
  ['GET', /^\/api\/ping$/, (_, __, q) => ping(q.get('range'))],
  ['GET', /^\/api\/metrics$/, (_, __, q) => metrics(q.get('server'), q.get('range'))],
  ['GET', /^\/api\/session$/, () => ({ ...SESSION, authenticated: loggedIn })],
  ['POST', /^\/api\/login$/, (_, body) => login(body)],
  ['GET', /^\/api\/status$/, () => status()],
  ['GET', /^\/api\/servers\/([^/]+)$/, key => server(key)],
  ['POST', /^\/api\/actions\/wake$/, () => wake()],
  ['POST', /^\/api\/actions\/shutdown$/, (_, body) => shutdown(body)],
  ['POST', /^\/api\/logout$/, () => { loggedIn = false; return { ok: true }; }],
];

export async function mockRequest(method, url, body) {
  await delay(rnd(150, 400));                // udaje opóźnienie sieci
  if (ctl.fail) throw new ApiError('brak połączenia z panelem', 0);
  const path = url.split('?')[0];
  for (const [m, re, fn] of routes) {
    const hit = m === method && path.match(re);
    if (hit) return structuredClone(fn(hit[1], body, new URLSearchParams(url.split('?')[1] || ''), hit));
  }
  throw new ApiError(`brak mocka dla ${method} ${path}`, 404);
}