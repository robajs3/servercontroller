import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api.js', () => ({ get: vi.fn(), action: vi.fn() }));
vi.mock('../session.jsx', () => ({ useSession: () => ({ agents: [{ key: 'nas', name: 'NAS' }] }) }));
vi.mock('../components/ContainerTimeline.jsx', () => ({ default: () => null }));
import { action, get } from '../api.js';
import Docker from './Docker.jsx';

const c = (over = {}) => ({
  id: 'aaaaaaaaaaaa', name: 'nginx', project: 'proxy', image: 'nginx:alpine', ports: [], state: 'running', running: true,
  health: null, cls: 'ok', cpu: 0.5, mem: 20 * 1024 ** 2, restarts: 0, exit_code: 0, oom: false,
  up_since: new Date().toISOString(), protected: false, ...over,
});
const CONTAINERS = [
  c({ id: 'aaaaaaaaaaaa', name: 'nginx' }),
  c({ id: 'bbbbbbbbbbbb', name: 'panel-web', protected: true }),
  c({ id: 'cccccccccccc', name: 'worker', state: 'restarting', cls: 'bad', exit_code: 1, restarts: 14 }),
  c({ id: 'dddddddddddd', name: 'backup', state: 'exited', running: false, cls: 'gray', up_since: null }),
];

beforeEach(() => {
  vi.resetAllMocks();
  get.mockImplementation(url => {
    if (url.endsWith('/containers')) return Promise.resolve({ state: { ok: true, error: null, checked: null, has_data: true }, containers: CONTAINERS });
    if (url.endsWith('/events')) return Promise.resolve([]);
    return Promise.resolve({ text: 'linia logu' });
  });
  action.mockResolvedValue({ ok: true, message: 'nginx: restart wykonane' });
});

const open = async () => {
  render(<MemoryRouter><Docker /></MemoryRouter>);
  await screen.findByText('nginx');
};
const row = name => within(screen.getByText(name).closest('tr'));

describe('Docker: przyciski zależne od stanu kontenera', () => {
  it('działający ma Restart i Stop, zatrzymany tylko Start, chroniony nie ma żadnego z nich', async () => {
    await open();
    expect(row('nginx').getByRole('button', { name: 'Restart' })).toBeVisible();
    expect(row('nginx').getByRole('button', { name: 'Stop' })).toBeVisible();
    expect(row('nginx').queryByRole('button', { name: 'Start' })).toBeNull();
    expect(row('backup').getByRole('button', { name: 'Start' })).toBeVisible();
    expect(row('backup').queryByRole('button', { name: 'Stop' })).toBeNull();
    expect(row('panel-web').queryByRole('button', { name: 'Restart' })).toBeNull();
    expect(row('panel-web').queryByRole('button', { name: 'Stop' })).toBeNull();
  });
});

describe('Docker: potwierdzenie restartu i stopu', () => {
  it('Restart otwiera dialog z nazwą kontenera i niczego jeszcze nie wykonuje', async () => {
    await open();
    await userEvent.click(row('nginx').getByRole('button', { name: 'Restart' }));
    expect(await screen.findByRole('dialog', { name: 'Zrestartować nginx?' })).toBeVisible();
    expect(action).not.toHaveBeenCalled();
  });

  it('Anuluj zamyka dialog bez wykonania akcji', async () => {
    await open();
    await userEvent.click(row('nginx').getByRole('button', { name: 'Stop' }));
    await userEvent.click(within(await screen.findByRole('dialog', { name: 'Zatrzymać nginx?' })).getByRole('button', { name: 'Anuluj' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(action).not.toHaveBeenCalled();
  });

  it('potwierdzenie wywołuje właściwy endpoint, pokazuje wynik i zamyka dialog', async () => {
    await open();
    await userEvent.click(row('nginx').getByRole('button', { name: 'Restart' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Restartuj' }));
    await waitFor(() => expect(action).toHaveBeenCalledWith('/api/docker/nas/c/aaaaaaaaaaaa/restart'));
    expect(await screen.findByText('nginx: restart wykonane')).toBeVisible();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('Stop kontenera w pętli restartów ostrzega, że wyłączy go na stałe', async () => {
    await open();
    await userEvent.click(row('worker').getByRole('button', { name: 'Stop' }));
    const dlg = await screen.findByRole('dialog', { name: 'Zatrzymać worker?' });
    expect(within(dlg).getByText(/pętli restartów/)).toBeVisible();
    expect(within(dlg).getByRole('button', { name: 'Zatrzymaj' })).toBeVisible();
  });

  it('Start wykonuje się od razu, bez pytania', async () => {
    await open();
    await userEvent.click(row('backup').getByRole('button', { name: 'Start' }));
    await waitFor(() => expect(action).toHaveBeenCalledWith('/api/docker/nas/c/dddddddddddd/start'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('Docker: znacznik aktualizacji', () => {
  it('kontenery i zdarzenia mają znacznik „Zaktualizowano”', async () => {
    await open();
    await waitFor(() => expect(screen.getAllByText(/Zaktualizowano/)).toHaveLength(2));
  });

  it('gdy odświeżenie się nie uda, oba znaczniki ostrzegają, a stare dane zostają na ekranie', async () => {
    await open();
    await waitFor(() => expect(screen.getAllByText(/Zaktualizowano/)).toHaveLength(2));
    get.mockRejectedValue(new Error('sieć'));
    await userEvent.click(row('backup').getByRole('button', { name: 'Start' }));
    await waitFor(() => expect(screen.getAllByText(/Odświeżanie nie działa/)).toHaveLength(2));
    expect(screen.queryByText(/Zaktualizowano/)).toBeNull();
    expect(screen.getByText('nginx')).toBeVisible();
  });
});
