import { useMemo, useState } from 'react';
import { get, qs } from '../api.js';
import { useChartColors } from '../chartColors.js';
import { usePoll } from '../hooks.js';
import { RANGES_PING, lastOf, maxOf } from '../format.js';
import ChartCanvas from './ChartCanvas.jsx';
import { RangeButtons, Updated } from './ui.jsx';

const SCALES = { y: { beginAtZero: true, suggestedMax: 100 } };
const line = (label, data, c) => ({ label, data, borderColor: c, pointRadius: 0, tension: .2 });

export default function ResourcesChart({ agents }) {
  const [srv, setSrv] = useState(agents[0].key);
  const [range, setRange] = useState('1h');
  const colors = useChartColors();
  const { data, error, updatedAt } = usePoll(() => get('/api/metrics?' + qs({ server: srv, range })), [srv, range], 15000);
  const { labels, datasets } = useMemo(() => {
    const d = data || [];
    return {
      labels: d.map(x => x.t),
      datasets: [line('CPU %', d.map(x => x.cpu), colors.cpu), line('RAM %', d.map(x => x.ram), colors.ram), line('Temp °C', d.map(x => x.temp), colors.temp)],
    };
  }, [data, colors]);
  const summary = useMemo(() => {
    if (!data) return '';
    if (!data.length) return `Zakres ${range}: brak pomiarów.`;
    const part = (name, key, unit) => {
      const v = data.map(x => x[key]);
      const last = lastOf(v);
      return last == null ? null : `${name} ostatnio ${last.toFixed(0)}${unit} (maks. ${maxOf(v).toFixed(0)}${unit})`;
    };
    const name = agents.find(a => a.key === srv)?.name || srv;
    return `${name}, zakres ${range}: ` + [part('CPU', 'cpu', '%'), part('RAM', 'ram', '%'), part('temperatura', 'temp', '°C')].filter(Boolean).join(', ') + '.';
  }, [data, range, srv, agents]);
  return (
    <section className="card">
      <div className="row"><h3>Zasoby</h3>
        {agents.map(a => <button key={a.key} className="ghost" aria-pressed={a.key === srv} onClick={() => setSrv(a.key)}>{a.name}</button>)}
        <RangeButtons ranges={RANGES_PING} value={range} onChange={setRange} />
      </div>
      <Updated at={updatedAt} error={error} />
      {error && <p className="err">Nie udało się pobrać danych: {error}</p>}
      <ChartCanvas labels={labels} datasets={datasets} range={range} scales={SCALES} label="Wykres zużycia zasobów serwera" summary={summary} />
    </section>
  );
}