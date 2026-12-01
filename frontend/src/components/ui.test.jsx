import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Msg } from './ui.jsx';

describe('Msg', () => {
  it('bez komunikatu nic nie renderuje', () => {
    const { container } = render(<Msg msg={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('sukces ma rolę status, błąd rolę alert', () => {
    const { rerender } = render(<Msg msg={{ ok: true, message: 'Zapisano' }} />);
    expect(screen.getByRole('status')).toHaveTextContent('Zapisano');
    rerender(<Msg msg={{ ok: false, message: 'Błąd zapisu' }} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Błąd zapisu');
  });

  it('walidacja pokazuje wynik polecenia w alercie', () => {
    render(<Msg msg={{ validation: true, output: 'yaml: line 3' }} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Walidacja nie przeszła');
    expect(screen.getByText('yaml: line 3')).toBeVisible();
  });

  it('przycisk zamknięcia pojawia się tylko z onClose i go wywołuje', async () => {
    const onClose = vi.fn();
    const { rerender } = render(<Msg msg={{ ok: true, message: 'Zapisano' }} />);
    expect(screen.queryByRole('button', { name: 'Zamknij komunikat' })).not.toBeInTheDocument();
    rerender(<Msg msg={{ ok: true, message: 'Zapisano' }} onClose={onClose} />);
    await userEvent.click(screen.getByRole('button', { name: 'Zamknij komunikat' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});