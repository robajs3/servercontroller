import { useState } from 'react';
import { get, qs } from '../api.js';
import { usePoll } from '../hooks.js';
import { describeAt, summaryText } from '../timeline.js';
import { RangeButtons, Updated } from './ui.jsx';

const clamp = v => Math.max(0, Math.min(100, v));

// Oś czasu kontenerów. Dotyk, mysz i klawiatura (strzałki) wybierają miejsce na osi,
// a szczegóły pokazuje wspólna linia pod wykresem (title nie działa na ekranach dotykowych).
export default function ContainerTimeline({ srv }) {
  const [range, setRange] = useState('24h');
  const [sel, setSel] = useState(null);        // {name, pos 0..100, text}
  const { data, error, updatedAt } = usePoll(() => get('/api/docker/timeline?' + qs({ server: srv, range })), [srv, range], 30000);

  const from = data ? new Date(data.from).getTime() : 0;
  const to = data ? new Date(data.to).getTime() : 0;
  const span = Math.max(to - from, 1);   // from == to (pusty zakres) nie może dać dzielenia przez zero
  const pct = t => clamp((new Date(t).getTime() - from) / span * 100);

  const pick = (row, pos) => {
    const t = from + pos / 100 * span;
    setSel({ name: row.name, pos, text: describeAt(row, t, span * 0.012) });
  };
  const onPointer = row => e => {
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width) pick(row, clamp((e.clientX - r.left) / r.width * 100));
  };
  const onKey = row => e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const cur = sel && sel.name === row.name ? sel.pos : 50;
    pick(row, clamp(cur + (e.key === 'ArrowRight' ? 2 : -2)));
  };

  return (
    <section className="card">
      <div className="row"><h3>Oś czasu</h3><RangeButtons ranges={['6h', '24h', '7d', '30d']} value={range} onChange={setRange} cls="sm" /></div>
      <Updated at={updatedAt} error={error} />
      {error && <p className="err">Nie udało się pobrać danych: {error}</p>}
      <div>
        {data && !data.rows.length && <p className="muted">Brak danych. Zdarzenia zbiera worker od swojego uruchomienia.</p>}
        {data && data.rows.map(r => {
          const sum = summaryText(r, from, to);
          return (
            <div className="tl-row" key={r.name}>
              <div className="tl-name" title={r.name}>{r.name}</div>
              <div className="tl-bar" tabIndex={0} role="group" aria-label={`${r.name}: ${sum}`}
                   onPointerDown={onPointer(r)} onPointerMove={onPointer(r)} onKeyDown={onKey(r)}>
                {r.segs.map(([s, e, st], i) => (
                  <i key={i} className={`s-${st}`} style={{ left: pct(s) + '%', width: Math.max(pct(e) - pct(s), .4) + '%' }} />
                ))}
                {r.marks.map(([t], i) => <b key={i} style={{ left: pct(t) + '%' }} />)}
                {sel && sel.name === r.name && <em className="tl-cur" style={{ left: sel.pos + '%' }} />}
              </div>
              <div className="tl-sum muted">{sum}</div>
            </div>
          );
        })}
      </div>
      <p className="tl-detail" aria-live="polite">{sel ? sel.text : 'Dotknij osi (albo użyj strzałek), aby zobaczyć szczegóły.'}</p>
      <p className="muted"><span className="dot s-up" /> działa <span className="dot s-crashed" /> awaria <span className="dot s-stopped" /> zatrzymany <span className="dot s-mark" /> restart / OOM</p>
    </section>
  );
}