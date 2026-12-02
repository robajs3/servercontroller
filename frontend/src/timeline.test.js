import { describe, expect, it } from 'vitest';
import { describeAt, summaryText } from './timeline.js';

const T0 = Date.UTC(2026, 10, 30, 0, 0, 0);
const h = n => new Date(T0 + n * 3600e3).toISOString();
const row = {
  name: 'db',
  segs: [[h(0), h(10), 'up'], [h(10), h(12), 'crashed'], [h(12), h(20), 'up']],
  marks: [[h(12), 'restart']],
};
const tol = 20 * 3600e3 * 0.012;   // 1,2% osi 20 h

describe('describeAt', () => {
  it('w środku odcinka podaje stan', () => {
    expect(describeAt(row, T0 + 5 * 3600e3, tol)).toContain('db: działa');
  });
  it('w odcinku awarii podaje awarię', () => {
    expect(describeAt(row, T0 + 11 * 3600e3, tol)).toContain('db: awaria');
  });
  it('blisko znacznika wybiera znacznik, a nie odcinek', () => {
    expect(describeAt(row, T0 + 12 * 3600e3 + 60e3, tol)).toContain('db: restart');
  });
  it('poza odcinkami mówi o braku danych', () => {
    expect(describeAt(row, T0 + 30 * 3600e3, tol)).toBe('db: brak danych w tym miejscu');
  });
});

describe('summaryText', () => {
  it('liczy udział stanów i sortuje malejąco', () => {
    expect(summaryText(row, T0, T0 + 20 * 3600e3)).toBe('działa 90%, awaria 10%');
  });
  it('przycina odcinki do zakresu', () => {
    expect(summaryText(row, T0 + 10 * 3600e3, T0 + 12 * 3600e3)).toBe('awaria 100%');
  });
  it('bez odcinków zwraca brak danych', () => {
    expect(summaryText({ name: 'x', segs: [], marks: [] }, T0, T0 + 3600e3)).toBe('brak danych');
  });
  it('pusty zakres (from == to) nie daje NaN ani dzielenia przez zero', () => {
    expect(summaryText(row, T0, T0)).toBe('brak danych');
  });
});
