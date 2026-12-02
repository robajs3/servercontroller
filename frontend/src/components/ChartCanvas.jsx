import { useEffect, useId, useRef } from 'react';
import {
  BarController, BarElement, CategoryScale, Chart, Legend, LineController, LineElement,
  LinearScale, PointElement, Tooltip,
} from 'chart.js';
import { useChartColors } from '../chartColors.js';
import { tickFmt } from '../format.js';

Chart.register(BarController, BarElement, CategoryScale, Legend, LineController, LineElement, LinearScale, PointElement, Tooltip);

// Chart.js nie czyta zmiennych CSS, a zmiana Chart.defaults nie przemalowuje osi istniejącego wykresu,
// więc kolory tekstu i siatki ustawiamy na instancji przy każdej zmianie motywu.
function paint(chart, k) {
  chart.options.color = k.text;
  for (const s of Object.values(chart.options.scales)) {
    s.ticks.color = k.text;
    s.title.color = k.text;
    s.grid.color = k.grid;
    s.border.color = k.grid;
  }
}

// Wykres liniowy z osią czasu (etykiety = ISO). `range` wpływa tylko na format etykiet osi X.
// Instancja powstaje raz; dane podmieniane są bez animacji, jak w oryginale.
export default function ChartCanvas({ labels, datasets, range, scales = {}, label, summary }) {
  const colors = useChartColors();
  const sumId = useId();
  const ref = useRef(null);
  const chart = useRef(null);
  const rangeRef = useRef(range);
  rangeRef.current = range;

  useEffect(() => {
    chart.current = new Chart(ref.current, {
      type: 'line',
      data: { labels: [], datasets: [] },
      options: {
        animation: false, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        scales: {
          x: { type: 'category', ticks: { maxTicksLimit: 8, callback(v) {
            return new Date(this.getLabelForValue(v)).toLocaleString('pl', tickFmt(rangeRef.current));
          } } },
          ...scales,
        },
      },
    });
    return () => { chart.current.destroy(); chart.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const c = chart.current; if (!c) return;
    paint(c, colors);
    c.data.labels = labels;
    c.data.datasets = datasets;
    c.update('none');
  }, [labels, datasets, range, colors]);

  return (
    <>
      <div className="chartbox"><canvas ref={ref} role="img" aria-label={label} aria-describedby={summary ? sumId : undefined} /></div>
      {summary && <p id={sumId} className="muted chart-sum">{summary}</p>}
    </>
  );
}