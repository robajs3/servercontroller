import { THEMES, THEME_LABELS } from '../theme.js';

const SHAPES = {
  auto: <><rect x="2" y="3" width="20" height="14" rx="2" /><line x1="8" y1="21" x2="16" y2="21" /><line x1="12" y1="17" x2="12" y2="21" /></>,
  light: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" /></>,
  dark: <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />,
};

// Kolejność przełączania: Auto -> Jasny -> Ciemny -> Auto.
export const nextTheme = mode => THEMES[(THEMES.indexOf(mode) + 1) % THEMES.length];

// Przycisk jest bezstanowy: tryb trzyma rodzic (Layout renderuje dwa przyciski, na PC i na telefonie, i oba muszą się zgadzać).
// `short` pomija w widocznym tekście słowo "Motyw:" (wąski pasek na telefonie); nazwa dla czytników zostaje pełna.
export default function ThemeToggle({ mode, onChange, className = 'ghost', short = false }) {
  const next = nextTheme(mode);
  return (
    <button type="button" className={`theme-btn ${className}`} onClick={() => onChange(next)}
      aria-label={`Motyw: ${THEME_LABELS[mode]}, zmień na ${THEME_LABELS[next]}`}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{SHAPES[mode]}</svg>
      <span>{short ? '' : 'Motyw: '}{THEME_LABELS[mode]}</span>
    </button>
  );
}
