// Motyw: auto (według systemu), jasny, ciemny. Wybór jest w localStorage, a atrybut data-theme na <html>
// nadpisuje prefers-color-scheme (reguły w styles.css). W trybie auto atrybutu nie ma.
export const THEMES = ['auto', 'light', 'dark'];
export const THEME_LABELS = { auto: 'Auto', light: 'Jasny', dark: 'Ciemny' };
// Kolory paska przeglądarki (meta theme-color): --bg obu palet.
export const THEME_COLOR = { light: '#f5f6f8', dark: '#0f1115' };

const KEY = 'theme';
const EVENT = 'themechange';
const QUERY = '(prefers-color-scheme: light)';

const store = {
  get() { try { return localStorage.getItem(KEY); } catch { return null; } },
  set(v) { try { localStorage.setItem(KEY, v); } catch { /* tryb prywatny */ } },
  remove() { try { localStorage.removeItem(KEY); } catch { /* tryb prywatny */ } },
};

const media = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(QUERY) : null);

export function getTheme() {
  const v = store.get();
  return THEMES.includes(v) ? v : 'auto';
}

// Motyw faktycznie widoczny: dla auto zależy od systemu (bez matchMedia: ciemny, jak domyślne :root).
export function resolveTheme(mode) {
  if (mode === 'light' || mode === 'dark') return mode;
  const m = media();
  return m && m.matches ? 'light' : 'dark';
}

export function applyTheme(mode = getTheme()) {
  const root = document.documentElement;
  if (mode === 'light' || mode === 'dark') root.setAttribute('data-theme', mode);
  else root.removeAttribute('data-theme');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', THEME_COLOR[resolveTheme(mode)]);
  // Powiadamia to, czego CSS nie przemaluje sam (np. wykresy Chart.js): także przy zmianie ustawienia systemu w trybie auto.
  window.dispatchEvent(new Event(EVENT));
}

// Nasłuch zmiany widocznego motywu. Zwraca funkcję odpinającą.
export function onThemeChange(fn) {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
}

// Zapisuje wybór i od razu go stosuje. Nieznana wartość = auto. Zwraca zastosowany tryb.
export function setTheme(mode) {
  const m = THEMES.includes(mode) ? mode : 'auto';
  if (m === 'auto') store.remove(); else store.set(m);
  applyTheme(m);
  return m;
}

// Wywołaj raz przy starcie aplikacji: stosuje zapisany motyw i w trybie auto reaguje na zmianę ustawienia systemu.
// Zwraca funkcję odpinającą nasłuch.
export function initTheme() {
  applyTheme();
  const m = media();
  if (!m || !m.addEventListener) return () => {};
  const onChange = () => { if (getTheme() === 'auto') applyTheme('auto'); };
  m.addEventListener('change', onChange);
  return () => m.removeEventListener('change', onChange);
}
