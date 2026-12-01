import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api.js', () => ({ get: vi.fn(), action: vi.fn(), qs: o => new URLSearchParams(o).toString() }));
vi.mock('../session.jsx', () => ({ useSession: () => ({ agents: [{ key: 'nas', name: 'NAS' }] }) }));
import { action, get } from '../api.js';
import Stacks from './Stacks.jsx';

const STACKS = [
  { name: 'proxy', path: '/srv/stacks/proxy', file: 'docker-compose.yml' },
  { name: 'monitoring', path: '/srv/stacks/monitoring', file: 'docker-compose.yml' },
];
const DONE = { id: 'j1', stack: 'proxy', action: 'up', status: 'done', rc: 0, output: 'Container proxy-nginx-1 Started' };

beforeEach(() => {
  vi.resetAllMocks();
  get.mockResolvedValue({ code: 200, error: null, stacks: STACKS });
  action.mockResolvedValue({ ok: true, job: DONE });
});

const open = async () => {
  render(<MemoryRouter><Stacks /></MemoryRouter>);
  await screen.findByText('proxy');
};
const card = name => within(screen.getByText(name).closest('.stackcard'));
const confirmBtn = async (title, label) => within(await screen.findByRole('dialog', { name: title })).getByRole('button', { name: label });

describe('Stacks: potwierdzenie Up, Restart i Down', () => {
  it('Up otwiera dialog z nazwą stosu i niczego jeszcze nie wykonuje', async () => {
    await open();
    await userEvent.click(card('proxy').getByRole('button', { name: 'Up' }));
    expect(await screen.findByRole('dialog', { name: 'Wykonać „up -d” dla proxy?' })).toBeVisible();
    expect(action).not.toHaveBeenCalled();
  });

  it('potwierdzenie Up wywołuje właściwy endpoint, pokazuje wynik zadania i zamyka dialog', async () => {
    await open();
    await userEvent.click(card('proxy').getByRole('button', { name: 'Up' }));
    await userEvent.click(await confirmBtn('Wykonać „up -d” dla proxy?', 'Uruchom'));
    await waitFor(() => expect(action).toHaveBeenCalledWith('/api/stacks/nas/proxy/run/up'));
    expect(await screen.findByText('proxy · up')).toBeVisible();
    expect(screen.getByText('OK')).toBeVisible();
    expect(screen.getByText('Container proxy-nginx-1 Started')).toBeVisible();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('Restart pyta o cały stos i ma przycisk „Restartuj”', async () => {
    await open();
    await userEvent.click(card('monitoring').getByRole('button', { name: 'Restart' }));
    await userEvent.click(await confirmBtn('Zrestartować cały stos monitoring?', 'Restartuj'));
    await waitFor(() => expect(action).toHaveBeenCalledWith('/api/stacks/nas/monitoring/run/restart'));
  });

  it('Down ostrzega, że wolumeny zostają, a przycisk potwierdzenia jest czerwony', async () => {
    await open();
    await userEvent.click(card('proxy').getByRole('button', { name: 'Down' }));
    const dlg = await screen.findByRole('dialog', { name: 'Wykonać „down” dla proxy?' });
    expect(within(dlg).getByText('Usuwa kontenery stosu, wolumeny zostają.')).toBeVisible();
    expect(within(dlg).getByRole('button', { name: 'Wykonaj down' })).toHaveClass('danger');
    expect(action).not.toHaveBeenCalled();
  });

  it('Anuluj zamyka dialog bez wykonania operacji', async () => {
    await open();
    await userEvent.click(card('proxy').getByRole('button', { name: 'Down' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Anuluj' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(action).not.toHaveBeenCalled();
  });
});

describe('Stacks: Pull i błędy', () => {
  it('Pull wykonuje się od razu, bez pytania', async () => {
    await open();
    await userEvent.click(card('proxy').getByRole('button', { name: 'Pull' }));
    await waitFor(() => expect(action).toHaveBeenCalledWith('/api/stacks/nas/proxy/run/pull'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('zadanie zakończone błędem pokazuje kod wyjścia, a odmowa agenta komunikat', async () => {
    action.mockResolvedValueOnce({ ok: true, job: { ...DONE, action: 'pull', rc: 1, output: 'pull access denied' } });
    await open();
    await userEvent.click(card('proxy').getByRole('button', { name: 'Pull' }));
    expect(await screen.findByText('błąd (1)')).toBeVisible();
    action.mockResolvedValueOnce({ ok: false, message: 'Agent niedostępny' });
    await userEvent.click(card('monitoring').getByRole('button', { name: 'Pull' }));
    expect(await screen.findByText('Agent niedostępny')).toBeVisible();
  });

  it('błąd agenta w liście pokazuje komunikat zamiast kart', async () => {
    get.mockResolvedValue({ code: null, error: 'ConnectError', stacks: [] });
    render(<MemoryRouter><Stacks /></MemoryRouter>);
    expect(await screen.findByText('Agent: ConnectError')).toBeVisible();
  });
});


describe('Stacks: przełącznik pliku w edytorze', () => {
  const editorGet = url => (url.includes('/file?')
    ? Promise.resolve({ ok: true, kind: url.includes('kind=env') ? 'env' : 'compose', content: 'A=1', exists: true, file: 'x' })
    : Promise.resolve({ code: 200, error: null, stacks: STACKS }));

  it('docker-compose i .env mają aria-pressed zgodne z wybranym plikiem', async () => {
    get.mockImplementation(editorGet);
    await open();
    await userEvent.click(card('proxy').getByRole('button', { name: 'Edytuj' }));
    expect(await screen.findByRole('button', { name: 'docker-compose', pressed: true })).toBeVisible();
    expect(screen.getByRole('button', { name: '.env', pressed: false })).toBeVisible();

    await userEvent.click(screen.getByRole('button', { name: '.env' }));
    expect(await screen.findByRole('button', { name: '.env', pressed: true })).toBeVisible();
    expect(screen.getByRole('button', { name: 'docker-compose', pressed: false })).toBeVisible();
    await waitFor(() => expect(get).toHaveBeenCalledWith('/api/stacks/nas/proxy/file?kind=env'));
  });
});
