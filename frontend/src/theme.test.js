import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { THEME_COLOR, applyTheme, getTheme, initTheme, onThemeChange, resolveTheme, setTheme } from './theme.js';

const html = document.documentElement;
const meta = () => document.querySelector('meta[name="theme-color"]');

// Atrapa matchMedia, którą da się przełączać jak ustawienie systemu.
function fakeSystem(light) {
  const listeners = new Set();
  const mq = {
    matches: light,
    addEventListener: (_, f) => listeners.add(f),
    removeEventListener: (_, f) => listeners.delete(f),
  };
  window.matchMedia = vi.fn(() => mq);
  return {
    listeners,
    set(v) { mq.matches = v; listeners.forEach(f => f({ matches: v })); },
  };
}

beforeEach(() => {
  localStorage.clear();
  html.removeAttribute('data-theme');
  document.head.innerHTML = '<meta name="theme-color" content="#0f1115">';
  delete window.matchMedia;
});
afterEach(() => { vi.restoreAllMocks(); delete window.matchMedia; });

describe('getTheme', () => {
  it('bez zapisu zwraca auto', () => {
    expect(getTheme()).toBe('auto');
  });

  it('ignoruje nieznaną zapisaną wartość', () => {
    localStorage.setItem('theme', 'fioletowy');
    expect(getTheme()).toBe('auto');
  });

  it('nie wywala się, gdy localStorage rzuca wyjątek', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('zablokowany'); });
    expect(getTheme()).toBe('auto');
  });
});

describe('setTheme', () => {
  it('ciemny i jasny: zapisuje wybór i ustawia data-theme', () => {
    expect(setTheme('light')).toBe('light');
    expect(html.getAttribute('data-theme')).toBe('light');
    expect(localStorage.getItem('theme')).toBe('light');
    expect(getTheme()).toBe('light');
    setTheme('dark');
    expect(html.getAttribute('data-theme')).toBe('dark');
    expect(getTheme()).toBe('dark');
  });

  it('auto: usuwa atrybut i zapis', () => {
    setTheme('dark');
    expect(setTheme('auto')).toBe('auto');
    expect(html.hasAttribute('data-theme')).toBe(false);
    expect(localStorage.getItem('theme')).toBeNull();
  });

  it('nieznana wartość działa jak auto', () => {
    setTheme('light');
    expect(setTheme('xyz')).toBe('auto');
    expect(html.hasAttribute('data-theme')).toBe(false);
  });

  it('stosuje motyw, nawet gdy zapis do localStorage się nie udał', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('pełny'); });
    expect(() => setTheme('light')).not.toThrow();
    expect(html.getAttribute('data-theme')).toBe('light');
  });
});

describe('meta theme-color', () => {
  it('jasny i ciemny ustawiają kolory --bg swoich palet', () => {
    setTheme('light');
    expect(meta().getAttribute('content')).toBe(THEME_COLOR.light);
    setTheme('dark');
    expect(meta().getAttribute('content')).toBe(THEME_COLOR.dark);
  });

  it('auto podąża za systemem', () => {
    fakeSystem(true);
    setTheme('auto');
    expect(meta().getAttribute('content')).toBe(THEME_COLOR.light);
    fakeSystem(false);
    setTheme('auto');
    expect(meta().getAttribute('content')).toBe(THEME_COLOR.dark);
  });

  it('brak znacznika meta nie powoduje błędu', () => {
    document.head.innerHTML = '';
    expect(() => setTheme('light')).not.toThrow();
  });
});

describe('resolveTheme', () => {
  it('bez matchMedia auto daje ciemny', () => {
    expect(resolveTheme('auto')).toBe('dark');
  });
  it('wybrany ręcznie wygrywa z systemem', () => {
    fakeSystem(true);
    expect(resolveTheme('dark')).toBe('dark');
  });
});

describe('initTheme', () => {
  it('stosuje zapisany motyw przy starcie', () => {
    localStorage.setItem('theme', 'light');
    initTheme();
    expect(html.getAttribute('data-theme')).toBe('light');
    expect(meta().getAttribute('content')).toBe(THEME_COLOR.light);
  });

  it('w trybie auto reaguje na zmianę systemu, a po odpięciu przestaje', () => {
    const sys = fakeSystem(false);
    const off = initTheme();
    expect(meta().getAttribute('content')).toBe(THEME_COLOR.dark);
    sys.set(true);
    expect(meta().getAttribute('content')).toBe(THEME_COLOR.light);
    off();
    expect(sys.listeners.size).toBe(0);
    sys.set(false);
    expect(meta().getAttribute('content')).toBe(THEME_COLOR.light);
  });

  it('wybrany ręcznie motyw ignoruje zmianę systemu', () => {
    const sys = fakeSystem(false);
    setTheme('dark');
    initTheme();
    sys.set(true);
    expect(html.getAttribute('data-theme')).toBe('dark');
    expect(meta().getAttribute('content')).toBe(THEME_COLOR.dark);
  });

  it('działa bez matchMedia', () => {
    const off = initTheme();
    expect(typeof off).toBe('function');
    expect(() => off()).not.toThrow();
  });
});

describe('onThemeChange', () => {
  it('wywołuje nasłuch przy setTheme', () => {
    const fn = vi.fn();
    const off = onThemeChange(fn);
    setTheme('light');
    expect(fn).toHaveBeenCalledTimes(1);
    off();
  });

  it('po odpięciu już nie wywołuje', () => {
    const fn = vi.fn();
    onThemeChange(fn)();
    setTheme('dark');
    expect(fn).not.toHaveBeenCalled();
  });

  it('w trybie auto wywołuje nasłuch przy zmianie ustawienia systemu', () => {
    const sys = fakeSystem(false);
    const stop = initTheme();
    const fn = vi.fn();
    const off = onThemeChange(fn);
    sys.set(true);
    expect(fn).toHaveBeenCalledTimes(1);
    off(); stop();
  });
});
