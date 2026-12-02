import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ErrorBoundary from './ErrorBoundary.jsx';

let broken = true;
const Bomb = () => { if (broken) throw new Error('boom w komponencie'); return <p>działa</p>; };

beforeEach(() => { broken = true; vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); });

describe('ErrorBoundary', () => {
  it('bez błędu renderuje dzieci', () => {
    broken = false;
    render(<ErrorBoundary><Bomb /></ErrorBoundary>);
    expect(screen.getByText('działa')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('wyjątek w renderze pokazuje alert z komunikatem zamiast pustej strony', () => {
    render(<ErrorBoundary><Bomb /></ErrorBoundary>);
    expect(screen.getByRole('alert')).toHaveTextContent('Coś poszło nie tak');
    expect(screen.getByRole('alert')).toHaveTextContent('boom w komponencie');
  });

  it('„Spróbuj ponownie” renderuje dzieci od nowa', async () => {
    render(<ErrorBoundary><Bomb /></ErrorBoundary>);
    broken = false;
    await userEvent.setup().click(screen.getByRole('button', { name: 'Spróbuj ponownie' }));
    expect(screen.getByText('działa')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('zmiana resetKey czyści błąd, a ta sama wartość go zostawia', () => {
    const { rerender } = render(<ErrorBoundary resetKey="/a"><Bomb /></ErrorBoundary>);
    broken = false;
    rerender(<ErrorBoundary resetKey="/a"><Bomb /></ErrorBoundary>);
    expect(screen.getByRole('alert')).toBeVisible();
    rerender(<ErrorBoundary resetKey="/b"><Bomb /></ErrorBoundary>);
    expect(screen.getByText('działa')).toBeVisible();
  });
});
