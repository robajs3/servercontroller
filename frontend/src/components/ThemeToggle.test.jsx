import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import ThemeToggle, { nextTheme } from './ThemeToggle.jsx';

describe('ThemeToggle', () => {
  it('pokazuje bieżący tryb i w nazwie mówi, na jaki zmieni', () => {
    render(<ThemeToggle mode="light" onChange={() => {}} />);
    const b = screen.getByRole('button', { name: 'Motyw: Jasny, zmień na Ciemny' });
    expect(b).toHaveTextContent('Motyw: Jasny');
  });

  it.each([['auto', 'light'], ['light', 'dark'], ['dark', 'auto']])('z trybu %s kliknięcie daje %s', async (from, to) => {
    const onChange = vi.fn();
    render(<ThemeToggle mode={from} onChange={onChange} />);
    await userEvent.setup().click(screen.getByRole('button'));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(to);
  });

  it('wersja short nie ma słowa "Motyw:" w widocznym tekście, ale ma je w nazwie', () => {
    render(<ThemeToggle mode="dark" onChange={() => {}} short />);
    const b = screen.getByRole('button', { name: /^Motyw: Ciemny/ });
    expect(b).toHaveTextContent(/^Ciemny$/);
  });

  it('nieznany tryb zaczyna cykl od auto', () => {
    expect(nextTheme('xyz')).toBe('auto');
  });
});
