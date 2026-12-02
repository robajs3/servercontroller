import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CameraSnap from './CameraSnap.jsx';

const show = () => render(<MemoryRouter><CameraSnap /></MemoryRouter>);
const img = () => screen.getByAltText('Podgląd kamery');

describe('CameraSnap: stan błędu', () => {
  it('na starcie pokazuje obraz i nie pokazuje komunikatu o błędzie', () => {
    show();
    expect(img()).toBeVisible();
    expect(img()).toHaveAttribute('src', '/camera/snapshot');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('błąd pobrania zdjęcia pokazuje komunikat i ukrywa zepsuty obrazek', () => {
    show();
    fireEvent.error(img());
    expect(screen.getByRole('alert')).toHaveTextContent('Kamera niedostępna');
    expect(img()).not.toBeVisible();
  });

  it('udane pobranie po błędzie czyści komunikat i przywraca obraz', () => {
    show();
    fireEvent.error(img());
    fireEvent.load(img());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(img()).toBeVisible();
  });
});

describe('CameraSnap: odświeżanie co 10 s', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('po błędzie następne odświeżenie ustawia nowy adres zdjęcia (ponowna próba)', () => {
    show();
    fireEvent.error(img());
    act(() => { vi.advanceTimersByTime(10000); });
    expect(img().getAttribute('src')).toMatch(/^\/camera\/snapshot\?t=\d+$/);
  });

  it('ukryta karta przeglądarki nie odświeża zdjęcia', () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    show();
    act(() => { vi.advanceTimersByTime(30000); });
    expect(img()).toHaveAttribute('src', '/camera/snapshot');
  });
});
