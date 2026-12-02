import { fmtShort } from './format.js';

export const STATE_LABEL = { up: 'działa', crashed: 'awaria', stopped: 'zatrzymany' };
const MARK_LABEL = { restart: 'restart', oom: 'OOM' };
const ms = t => new Date(t).getTime();

// Co jest na osi kontenera `row` w chwili t (ms): znacznik w promieniu `tol` ms albo odcinek stanu
export function describeAt(row, t, tol) {
  let best = null;
  for (const [m, k] of row.marks) {
    const d = Math.abs(ms(m) - t);
    if (d <= tol && (!best || d < best.d)) best = { d, m, k };
  }
  if (best) return `${row.name}: ${MARK_LABEL[best.k] || best.k}, ${fmtShort(best.m)}`;
  const seg = row.segs.find(([s, e]) => t >= ms(s) && t <= ms(e));
  if (seg) return `${row.name}: ${STATE_LABEL[seg[2]] || seg[2]}, ${fmtShort(seg[0])} → ${fmtShort(seg[1])}`;
  return `${row.name}: brak danych w tym miejscu`;
}

// Udział czasu w stanach w zakresie [from, to] (ms) jako tekst, np. "działa 95%, awaria 5%"
export function summaryText(row, from, to) {
  const span = Math.max(to - from, 1);   // from == to nie może dać dzielenia przez zero
  const acc = {};
  for (const [s, e, st] of row.segs) {
    const a = Math.max(ms(s), from), b = Math.min(ms(e), to);
    if (b > a) acc[st] = (acc[st] || 0) + (b - a);
  }
  const parts = Object.entries(acc).sort((x, y) => y[1] - x[1]).map(([st, v]) => {
    const p = v / span * 100;
    return `${STATE_LABEL[st] || st} ${p < 1 ? '<1' : Math.round(p)}%`;
  });
  return parts.length ? parts.join(', ') : 'brak danych';
}