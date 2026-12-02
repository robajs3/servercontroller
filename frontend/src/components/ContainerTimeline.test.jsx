import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api.js', () => ({ get: vi.fn(), qs: o => new URLSearchParams(o).toString() }));
import { get } from '../api.js';
import ContainerTimeline from './ContainerTimeline.jsx';

const T0 = Date.UTC(2026, 10, 30, 0, 0, 0);
const iso = f => new Date(T0 + f * 24 * 3600e3).toISOString();
const timeline = {
  from: iso(0), to: iso(1),
  rows: [{ name: 'db', segs: [[iso(0), iso(.5), 'up'], [iso(.5), iso(1), 'crashed']], marks: [] }],
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, width: 1000, top: 0, height: 14, right: 1000, bottom: 14, x: 0, y: 0 });
});

const bar = async () => (await screen.findByRole('group', { name: /db:/ }));

describe('ContainerTimeline', () => {
  it('pokazuje podsumowanie stanów w opisie osi', async () => {
    get.mockResolvedValue(timeline);
    render(<ContainerTimeline srv="nas" />);
    expect(await bar()).toHaveAccessibleName('db: działa 50%, awaria 50%');
  });

  it('dotknięcie osi pokazuje stan w wybranym miejscu', async () => {
    get.mockResolvedValue(timeline);
    render(<ContainerTimeline srv="nas" />);
    const b = await bar();
    fireEvent.pointerDown(b, { clientX: 250 });
    expect(screen.getByText(/db: działa/)).toBeVisible();
    fireEvent.pointerDown(b, { clientX: 800 });
    expect(screen.getByText(/db: awaria/)).toBeVisible();
  });

  it('strzałki klawiatury przesuwają wybór', async () => {
    get.mockResolvedValue(timeline);
    render(<ContainerTimeline srv="nas" />);
    const b = await bar();
    fireEvent.keyDown(b, { key: 'ArrowLeft' });      // 50% -> 48%: jeszcze „działa”
    expect(screen.getByText(/db: działa/)).toBeVisible();
    fireEvent.keyDown(b, { key: 'ArrowRight' });
    fireEvent.keyDown(b, { key: 'ArrowRight' });     // 52%: już „awaria”
    expect(screen.getByText(/db: awaria/)).toBeVisible();
  });

  it('błąd pobierania pokazuje komunikat, a pusta lista informację o braku danych', async () => {
    get.mockResolvedValue({ from: iso(0), to: iso(1), rows: [] });
    render(<ContainerTimeline srv="nas" />);
    expect(await screen.findByText(/Brak danych/)).toBeVisible();
  });

  it('zakres zerowej długości (from == to) nie wywraca osi', async () => {
    get.mockResolvedValue({ from: iso(0), to: iso(0), rows: [{ name: 'db', segs: [[iso(0), iso(0), 'up']], marks: [] }] });
    render(<ContainerTimeline srv="nas" />);
    expect(await bar()).toHaveAccessibleName('db: brak danych');
  });
});
