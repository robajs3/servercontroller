import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api.js', () => ({ get: vi.fn() }));
import { get } from '../api.js';
import ServerCard from './ServerCard.jsx';

const agent = { key: 'optiplex', name: 'Dell OptiPlex' };
const data = (over = {}) => ({
  name: 'Dell OptiPlex',
  state: {
    ok: true, last_ok: null, error: null,
    data: {
      hostname: 'dell', os: 'Ubuntu 24.04', uptime: 90000,
      cpu: { model: 'i5', cores: 4, threads: 4, percent: 12.4, load: [0.1, 0.2, 0.3] },
      mem: { percent: 40, used: 4e9, total: 1e10 },
      disks: [{ mount: '/', percent: 55, used: 5e10, total: 1e11, fstype: 'ext4' }],
      rates: { rx: 1000, tx: 500 },
    },
    ...over,
  },
});

beforeEach(() => { vi.resetAllMocks(); });

describe('ServerCard', () => {
  it('ładowanie: nazwa serwera i stan zajętości', () => {
    get.mockReturnValue(new Promise(() => {}));
    const { container } = render(<ServerCard agent={agent} />);
    expect(screen.getByRole('heading', { name: 'Dell OptiPlex' })).toBeVisible();
    expect(screen.getByText('Ładowanie…')).toBeVisible();
    expect(container.querySelector('section')).toHaveAttribute('aria-busy', 'true');
  });

  it('błąd bez danych: nazwa serwera i komunikat z rolą alert', async () => {
    get.mockRejectedValue(new Error('brak połączenia z panelem'));
    render(<ServerCard agent={agent} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Nie udało się pobrać danych: brak połączenia z panelem');
    expect(screen.getByRole('heading', { name: 'Dell OptiPlex' })).toBeVisible();
  });

  it('po odpowiedzi pokazuje agenta, metryki i znacznik aktualizacji', async () => {
    get.mockResolvedValue(data());
    render(<ServerCard agent={agent} />);
    expect(await screen.findByText('agent OK')).toBeVisible();
    expect(screen.getByText(/Zaktualizowano/)).toBeVisible();
    expect(get).toHaveBeenCalledWith('/api/servers/optiplex');
  });

  it('agent nie odpowiada: pokazuje ostatnie znane dane i powód', async () => {
    get.mockResolvedValue(data({ ok: false, last_ok: '2026-12-01T10:00:00Z', error: 'timeout' }));
    render(<ServerCard agent={agent} />);
    expect(await screen.findByText('agent nie odpowiada')).toBeVisible();
    expect(screen.getByText(/Ostatnie znane dane z/)).toHaveTextContent('timeout');
  });
});
