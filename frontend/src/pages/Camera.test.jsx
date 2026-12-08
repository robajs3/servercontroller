import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../session.jsx', () => ({ useSession: vi.fn() }));
import { useSession } from '../session.jsx';
import Camera from './Camera.jsx';

const img = () => screen.getByAltText('Podgląd kamery');
const alert = () => screen.queryByRole('alert');

beforeEach(() => { vi.resetAllMocks(); useSession.mockReturnValue({ camera_enabled: true, camera_max_seconds: 300 }); });

describe('Camera: kamera wyłączona', () => {
  it('pokazuje informację zamiast podglądu', () => {
    useSession.mockReturnValue({ camera_enabled: false, camera_max_seconds: 300 });
    render(<Camera />);
    expect(screen.getByText('Kamera jest wyłączona w konfiguracji panelu.')).toBeVisible();
    expect(screen.queryByAltText('Podgląd kamery')).toBeNull();
  });
});

describe('Camera: stan błędu', () => {
  it('błąd zdjęcia pokazuje komunikat i ukrywa zepsuty obrazek', () => {
    render(<Camera />);
    expect(alert()).toBeNull();
    fireEvent.error(img());
    expect(alert()).toHaveTextContent('Kamera niedostępna lub zbyt wiele podglądów naraz');
    expect(img()).not.toBeVisible();
  });

  it('„Odśwież zdjęcie” czyści błąd i daje nowy adres zdjęcia, bez statusu „Zatrzymano”', async () => {
    render(<Camera />);
    fireEvent.error(img());
    await userEvent.click(screen.getByRole('button', { name: 'Odśwież zdjęcie' }));
    expect(alert()).toBeNull();
    expect(img()).toBeVisible();
    expect(img().getAttribute('src')).toMatch(/^\/camera\/snapshot\?t=\d+$/);
    expect(screen.queryByText(/Zatrzymano/)).toBeNull();
  });

  it('„Odśwież zdjęcie” w trakcie podglądu na żywo zatrzymuje strumień i pokazuje zdjęcie', async () => {
    render(<Camera />);
    await userEvent.click(screen.getByRole('button', { name: '▶ Na żywo' }));
    expect(img().getAttribute('src')).toMatch(/^\/camera\/stream\?t=\d+$/);
    await userEvent.click(screen.getByRole('button', { name: 'Odśwież zdjęcie' }));
    expect(img().getAttribute('src')).toMatch(/^\/camera\/snapshot\?t=\d+$/);
    expect(screen.getByText('Zatrzymano (widoczne zdjęcie).')).toBeVisible();
  });

  it('„Na żywo” przełącza na strumień, a błąd strumienia pokazuje komunikat bez statusu „Na żywo”', async () => {
    render(<Camera />);
    await userEvent.click(screen.getByRole('button', { name: '▶ Na żywo' }));
    expect(img().getAttribute('src')).toMatch(/^\/camera\/stream\?t=\d+$/);
    expect(screen.getByText(/^Na żywo\./)).toBeVisible();
    fireEvent.error(img());
    expect(alert()).toBeVisible();
    expect(screen.queryByText(/^Na żywo\./)).toBeNull();
  });

  it('ponowne „Na żywo” po błędzie czyści komunikat', async () => {
    render(<Camera />);
    fireEvent.error(img());
    await userEvent.click(screen.getByRole('button', { name: '▶ Na żywo' }));
    expect(alert()).toBeNull();
    expect(img()).toBeVisible();
  });

  it('udane załadowanie po błędzie czyści komunikat', () => {
    render(<Camera />);
    fireEvent.error(img());
    fireEvent.load(img());
    expect(alert()).toBeNull();
    expect(img()).toBeVisible();
  });
});
