import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../session.jsx', () => ({ useSession: () => ({ camera_enabled: false, logout: vi.fn() }) }));
vi.mock('../pwa.js', () => ({ resyncPush: vi.fn() }));
vi.mock('./InstallBanner.jsx', () => ({ default: () => null }));
import Layout from './Layout.jsx';

const html = document.documentElement;
const toggles = () => screen.getAllByRole('button', { name: /^Motyw:/ });
const renderLayout = () => render(
  <MemoryRouter><Routes><Route element={<Layout />}><Route index element={<p>treść</p>} /></Route></Routes></MemoryRouter>,
);

beforeEach(() => {
  localStorage.clear();
  html.removeAttribute('data-theme');
  delete window.matchMedia;
});

describe('Layout: przełącznik motywu', () => {
  it('są dwa przyciski (lewy pasek i górny pasek), oba w trybie Auto', () => {
    renderLayout();
    expect(toggles()).toHaveLength(2);
    toggles().forEach(b => expect(b).toHaveAccessibleName('Motyw: Auto, zmień na Jasny'));
  });

  it('kliknięcie zmienia data-theme, zapisuje wybór i synchronizuje oba przyciski', async () => {
    renderLayout();
    await userEvent.setup().click(toggles()[0]);
    expect(html.getAttribute('data-theme')).toBe('light');
    expect(localStorage.getItem('theme')).toBe('light');
    toggles().forEach(b => expect(b).toHaveAccessibleName('Motyw: Jasny, zmień na Ciemny'));
  });

  it('drugi przycisk też działa, a trzecie kliknięcie wraca do Auto i czyści zapis', async () => {
    renderLayout();
    const u = userEvent.setup();
    await u.click(toggles()[1]);
    await u.click(toggles()[0]);
    expect(html.getAttribute('data-theme')).toBe('dark');
    await u.click(toggles()[1]);
    expect(html.hasAttribute('data-theme')).toBe(false);
    expect(localStorage.getItem('theme')).toBeNull();
    toggles().forEach(b => expect(b).toHaveAccessibleName('Motyw: Auto, zmień na Jasny'));
  });

  it('zaczyna od zapisanego wyboru', () => {
    localStorage.setItem('theme', 'dark');
    renderLayout();
    toggles().forEach(b => expect(b).toHaveAccessibleName('Motyw: Ciemny, zmień na Auto'));
  });
});
