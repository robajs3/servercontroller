import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api.js', () => ({ ApiError: class ApiError extends Error {}, get: vi.fn(), post: vi.fn() }));
vi.mock('../pwa.js', () => ({
  disablePush: vi.fn(), enablePush: vi.fn(), getSub: vi.fn(), testPush: vi.fn(),
  hasPush: false, isIOS: false, standalone: () => false,
}));
import { get, post } from '../api.js';
import Notifications from './Notifications.jsx';

const SUBS = [
  { id: 1, device: 'Chrome, Windows', created: '2026-11-01T10:00:00Z', last_ok: '2026-12-01T08:00:00Z' },
  { id: 2, device: 'Safari, iPhone', created: '2026-11-20T10:00:00Z', last_ok: null },
];
const PAGE = (subs = SUBS) => ({
  configured: true,
  settings: { enabled: true, main_down: true, agent_down: true, containers: true, resolved: true, cpu: 90, ram: 90, disk: 90, temp: 80, hold_min: 3 },
  limits: { cpu: [0, 100], ram: [0, 100], disk: [0, 100], temp: [0, 150], hold_min: [1, 60] },
  subs, active: [], events: [],
});

beforeEach(() => {
  vi.resetAllMocks();
  get.mockResolvedValue(PAGE());
  post.mockResolvedValue({ ok: true });
});

const open = async () => {
  render(<Notifications />);
  await screen.findByText('Chrome, Windows');
};
const row = name => within(screen.getByText(name).closest('tr'));

describe('Notifications: usuwanie urządzenia', () => {
  it('Usuń otwiera dialog z nazwą urządzenia i niczego jeszcze nie usuwa', async () => {
    await open();
    await userEvent.click(row('Chrome, Windows').getByRole('button', { name: 'Usuń' }));
    const dlg = await screen.findByRole('dialog', { name: 'Usunąć urządzenie?' });
    expect(within(dlg).getByText('Chrome, Windows przestanie dostawać powiadomienia.')).toBeVisible();
    expect(within(dlg).getByRole('button', { name: 'Usuń' })).toHaveClass('danger');
    expect(post).not.toHaveBeenCalled();
  });

  it('Anuluj zamyka dialog bez wywołania API, a urządzenie zostaje na liście', async () => {
    await open();
    await userEvent.click(row('Chrome, Windows').getByRole('button', { name: 'Usuń' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Anuluj' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(post).not.toHaveBeenCalled();
    expect(screen.getByText('Chrome, Windows')).toBeVisible();
  });

  it('potwierdzenie usuwa wskazane urządzenie (id z wiersza), odświeża listę i zamyka dialog', async () => {
    get.mockResolvedValueOnce(PAGE()).mockResolvedValueOnce(PAGE([SUBS[0]]));
    await open();
    await userEvent.click(row('Safari, iPhone').getByRole('button', { name: 'Usuń' }));
    const dlg = await screen.findByRole('dialog', { name: 'Usunąć urządzenie?' });
    expect(within(dlg).getByText('Safari, iPhone przestanie dostawać powiadomienia.')).toBeVisible();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Usuń' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/api/push/delete', { id: 2 }));
    await waitFor(() => expect(screen.queryByText('Safari, iPhone')).toBeNull());
    expect(screen.getByText('Chrome, Windows')).toBeVisible();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('błąd serwera pokazuje komunikat, zamyka dialog i zostawia urządzenie na liście', async () => {
    post.mockRejectedValue(new Error('Nie znaleziono urządzenia'));
    await open();
    await userEvent.click(row('Chrome, Windows').getByRole('button', { name: 'Usuń' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Usuń' }));
    expect(await screen.findByText('Nie znaleziono urządzenia')).toBeVisible();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText('Chrome, Windows')).toBeVisible();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('bez urządzeń pokazuje informację zamiast tabeli', async () => {
    get.mockResolvedValue(PAGE([]));
    render(<Notifications />);
    expect(await screen.findByText('Żadne urządzenie nie ma jeszcze włączonych powiadomień.')).toBeVisible();
  });
});
