import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHART_COLORS, chartColors, useChartColors } from './chartColors.js';
import { initTheme, setTheme } from './theme.js';

// Kontrast WCAG koloru #rrggbb albo #rrggbbaa (alfa mieszana z tłem) względem tła.
const lum = ([r, g, b]) => [r, g, b].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
  .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
function contrast(fg, bg) {
  const a = fg.length === 9 ? parseInt(fg.slice(7), 16) / 255 : 1;
  const f = rgb(fg).map((v, i) => v * a + rgb(bg)[i] * (1 - a));
  const [hi, lo] = [lum(f), lum(rgb(bg))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const SERIES = ['ping', 'max', 'loss', 'cpu', 'ram', 'temp'];

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  delete window.matchMedia;
});
afterEach(() => { delete window.matchMedia; });

describe('chartColors', () => {
  it('ciemny zachowuje dotychczasowe kolory', () => {
    expect(chartColors('dark')).toMatchObject({
      ping: '#4ade80', max: '#60a5fa55', loss: '#f87171', cpu: '#60a5fa', ram: '#c084fc', temp: '#fb923c',
      text: '#8b93a1', grid: '#262a33',
    });
  });

  it('jasny ma inne kolory niż ciemny', () => {
    for (const k of Object.keys(CHART_COLORS.dark)) expect(chartColors('light')[k]).not.toBe(chartColors('dark')[k]);
  });

  it('nieznany motyw daje ciemny', () => {
    expect(chartColors('auto')).toBe(CHART_COLORS.dark);
    expect(chartColors(undefined)).toBe(CHART_COLORS.dark);
  });

  it('serie i opisy osi w jasnym mają >= 3:1 na białej karcie', () => {
    for (const k of [...SERIES, 'text']) expect(contrast(CHART_COLORS.light[k], '#ffffff'), k).toBeGreaterThanOrEqual(3);
  });

  it('serie i opisy osi w ciemnym mają >= 3:1 na karcie #181b22 (poza półprzezroczystą linią max)', () => {
    for (const k of [...SERIES.filter(s => s !== 'max'), 'text']) expect(contrast(CHART_COLORS.dark[k], '#181b22'), k).toBeGreaterThanOrEqual(3);
  });
});

describe('useChartColors', () => {
  it('bez zapisanego motywu i bez matchMedia daje ciemny', () => {
    const { result } = renderHook(() => useChartColors());
    expect(result.current).toBe(CHART_COLORS.dark);
  });

  it('zmienia paletę po setTheme', () => {
    const { result } = renderHook(() => useChartColors());
    act(() => { setTheme('light'); });
    expect(result.current).toBe(CHART_COLORS.light);
    act(() => { setTheme('dark'); });
    expect(result.current).toBe(CHART_COLORS.dark);
  });

  it('w trybie auto reaguje na zmianę ustawienia systemu', () => {
    const listeners = new Set();
    const mq = { matches: false, addEventListener: (_, f) => listeners.add(f), removeEventListener: (_, f) => listeners.delete(f) };
    window.matchMedia = vi.fn(() => mq);
    const stop = initTheme();
    const { result } = renderHook(() => useChartColors());
    expect(result.current).toBe(CHART_COLORS.dark);
    act(() => { mq.matches = true; listeners.forEach(f => f({ matches: true })); });
    expect(result.current).toBe(CHART_COLORS.light);
    stop();
  });

  it('po odmontowaniu nie nasłuchuje', () => {
    const { result, unmount } = renderHook(() => useChartColors());
    unmount();
    act(() => { setTheme('light'); });
    expect(result.current).toBe(CHART_COLORS.dark);
  });
});
