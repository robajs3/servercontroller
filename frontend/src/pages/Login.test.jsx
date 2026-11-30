import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('../session.jsx', () => ({ useSession: () => ({ refresh }) }));
vi.mock('../api.js', async importOriginal => ({ ...(await importOriginal()), post: vi.fn() }));
import { ApiError, post } from '../api.js';
import Login from './Login.jsx';

const flush = () => act(async () => {});
const fill = async (u, code = '123456') => {
  await u.type(screen.getByLabelText('Użytkownik'), 'jan');
  await u.type(screen.getByLabelText('Hasło'), 'tajne');
  await u.type(screen.getByLabelText('Kod 2FA (6 cyfr)'), code);
};
const submit = () => screen.getByRole('button');
const login = async () => {
  const u = userEvent.setup();
  render(<Login />);
  await fill(u);
  await u.click(submit());
  await flush();
};

beforeEach(() => { vi.resetAllMocks(); });
afterEach(() => { vi.useRealTimers(); });

describe('Login', () => {
  it('pola mają etykiety, a kod wymaga 6 cyfr', () => {
    render(<Login />);
    const code = screen.getByLabelText('Kod 2FA (6 cyfr)');
    expect(code).toHaveAttribute('pattern', '[0-9]{6}');
    expect(code).toHaveAttribute('inputmode', 'numeric');
    expect(screen.getByLabelText('Hasło')).toHaveAttribute('type', 'password');
  });

  it('poprawne dane: wysyła je bez obsługi 401 i odświeża sesję', async () => {
    post.mockResolvedValue({ ok: true });
    await login();
    expect(post).toHaveBeenCalledWith('/api/login', { username: 'jan', password: 'tajne', code: '123456' }, { auth: false });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('błędne dane: komunikat z rolą alert, czyści hasło i kod, fokus na haśle', async () => {
    post.mockRejectedValue(new ApiError('Nieprawidłowe dane logowania', 401));
    await login();
    expect(screen.getByRole('alert')).toHaveTextContent('Nieprawidłowe dane logowania');
    expect(screen.getByLabelText('Użytkownik')).toHaveValue('jan');
    expect(screen.getByLabelText('Hasło')).toHaveValue('');
    expect(screen.getByLabelText('Kod 2FA (6 cyfr)')).toHaveValue('');
    expect(screen.getByLabelText('Hasło')).toHaveFocus();
    expect(submit()).toBeEnabled();
  });

  // zegar udajemy tylko dla Date i setInterval (odliczanie); setTimeout zostaje prawdziwy dla userEvent
  it('429 z Retry-After: blokuje przycisk i odlicza do zera', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    post.mockRejectedValue(new ApiError('Zbyt wiele żądań', 429, null, 30));
    await login();
    expect(screen.getByRole('alert')).toHaveTextContent('Zbyt wiele prób logowania');
    expect(submit()).toBeDisabled();
    expect(submit()).toHaveTextContent('Spróbuj za 30 s');
    await act(async () => { vi.advanceTimersByTime(10000); });
    expect(submit()).toHaveTextContent('Spróbuj za 20 s');
    await act(async () => { vi.advanceTimersByTime(20000); });
    expect(submit()).toBeEnabled();
    expect(submit()).toHaveTextContent('Zaloguj');
  });

  it('429 bez Retry-After: odlicza domyślne 60 s', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    post.mockRejectedValue(new ApiError('Zbyt wiele żądań', 429));
    await login();
    expect(submit()).toBeDisabled();
    expect(submit()).toHaveTextContent('Spróbuj za 60 s');
  });
});