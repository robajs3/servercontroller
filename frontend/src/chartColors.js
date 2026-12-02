import { useEffect, useState } from 'react';
import { getTheme, onThemeChange, resolveTheme } from './theme.js';

// Chart.js nie czyta zmiennych CSS, więc kolory wykresów są tu, osobno dla każdego motywu.
// text i grid: osie i siatka (jak --mut i --line). Serie: ciemny jak dotąd, jasny >= 3:1 na białej karcie.
export const CHART_COLORS = {
  dark: {
    text: '#8b93a1', grid: '#262a33',
    ping: '#4ade80', max: '#60a5fa55', loss: '#f87171',
    cpu: '#60a5fa', ram: '#c084fc', temp: '#fb923c',
  },
  light: {
    text: '#5b6472', grid: '#d5d9e0',
    ping: '#15803d', max: '#2563ebcc', loss: '#b91c1c',
    cpu: '#2563eb', ram: '#7e22ce', temp: '#c2410c',
  },
};

// Czysta funkcja: nieznany motyw = ciemny (jak domyślne :root).
export const chartColors = theme => CHART_COLORS[theme === 'light' ? 'light' : 'dark'];

const current = () => chartColors(resolveTheme(getTheme()));

// Aktualna paleta; odświeża komponent po zmianie motywu (także auto po zmianie ustawienia systemu).
// Zwraca ten sam obiekt, dopóki motyw się nie zmieni, więc nadaje się do zależności useMemo/useEffect.
export function useChartColors() {
  const [colors, setColors] = useState(current);
  useEffect(() => {
    const sync = () => setColors(current());
    sync();
    return onThemeChange(sync);
  }, []);
  return colors;
}
