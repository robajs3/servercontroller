import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CHART_COLORS } from '../chartColors.js';
import { setTheme } from '../theme.js';
import ChartCanvas from './ChartCanvas.jsx';

// jsdom nie ma canvasu, więc Chart.js jest atrapą: zapamiętuje opcje, które ChartCanvas ustawia na instancji.
const made = vi.hoisted(() => []);
vi.mock('chart.js', () => {
  class Chart {
    static register() {}
    constructor(_canvas, cfg) {
      const scales = {};
      for (const [k, v] of Object.entries(cfg.options.scales)) scales[k] = { ticks: {}, title: {}, grid: {}, border: {}, ...v };
      this.options = { ...cfg.options, scales };
      this.data = cfg.data;
      this.update = vi.fn();
      this.destroy = vi.fn();
      made.push(this);
    }
  }
  const stub = {};
  return { Chart, BarController: stub, BarElement: stub, CategoryScale: stub, Legend: stub, LineController: stub, LineElement: stub, LinearScale: stub, PointElement: stub, Tooltip: stub };
});

const props = { labels: ['2026-12-02T10:00:00Z'], datasets: [{ label: 'a', data: [1] }], range: '1h', scales: { y: {}, y1: {} }, label: 'wykres' };
const axes = c => Object.values(c.options.scales);

beforeEach(() => {
  made.length = 0;
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  delete window.matchMedia;
});

describe('ChartCanvas: kolory osi', () => {
  it('w ciemnym ustawia kolory tekstu i siatki na każdej osi i w legendzie', () => {
    render(<ChartCanvas {...props} />);
    const c = made[0];
    expect(c.options.color).toBe(CHART_COLORS.dark.text);
    expect(Object.keys(c.options.scales)).toEqual(['x', 'y', 'y1']);
    for (const s of axes(c)) {
      expect(s.ticks.color).toBe(CHART_COLORS.dark.text);
      expect(s.title.color).toBe(CHART_COLORS.dark.text);
      expect(s.grid.color).toBe(CHART_COLORS.dark.grid);
      expect(s.border.color).toBe(CHART_COLORS.dark.grid);
    }
  });

  it('po zmianie motywu przemalowuje istniejący wykres bez tworzenia nowego', () => {
    render(<ChartCanvas {...props} />);
    const c = made[0];
    const before = c.update.mock.calls.length;
    act(() => { setTheme('light'); });
    expect(made).toHaveLength(1);
    expect(c.options.color).toBe(CHART_COLORS.light.text);
    for (const s of axes(c)) {
      expect(s.ticks.color).toBe(CHART_COLORS.light.text);
      expect(s.grid.color).toBe(CHART_COLORS.light.grid);
    }
    expect(c.update.mock.calls.length).toBeGreaterThan(before);
    expect(c.update).toHaveBeenLastCalledWith('none');
  });

  it('odpina wykres przy odmontowaniu', () => {
    const { unmount } = render(<ChartCanvas {...props} />);
    unmount();
    expect(made[0].destroy).toHaveBeenCalled();
  });
});
