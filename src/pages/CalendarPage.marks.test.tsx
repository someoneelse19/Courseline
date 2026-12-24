import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { AuthProvider } from '../context/AuthContext';
import { LanguageProvider } from '../context/LanguageContext';
import { PullProvider } from '../context/PullContext';
import { ThemeProvider } from '../context/ThemeContext';
import { TODAY_ALONE } from '../components/Calendar/dayMark';
import { installFetch, json } from '../test/fakeFetch';
import { stubPhone } from '../test/phoneScreen';

// What the calendar marks, in the small month and in the view: the week on screen (a band), the clicked day, and today.
// Today is Wednesday, October 7, 2026, and weeks start on Monday.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 9, 7, 11) });
  localStorage.clear();
  localStorage.setItem('courseline.credentials', JSON.stringify({ baseUrl: 'https://school.test', token: 'T' }));
  localStorage.setItem('courseline.welcome', 'done');
  localStorage.setItem('theme', 'light');
  localStorage.setItem('courseline.clock', JSON.stringify({ firstDay: 1 }));
  installFetch((c) => {
    const p = c.url.pathname.replace(/^\/canvas-proxy/, '');
    if (p === '/api/v1/users/self/profile') return json({ id: 42, name: 'Sam Student', short_name: 'Sam' });
    if (p === '/api/v1/courses') return json([{ id: 1, name: 'Biology', enrollments: [] }]);
    if (/assignments|appointment_groups|groups|calendar_events|planner/.test(p)) return json([]);
    return undefined;
  });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function show(entry: string | { pathname: string; search: string; state: unknown }, ready: () => unknown = () => small()) {
  await act(async () =>
    root.render(
      <ThemeProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={[entry]}>
            <LanguageProvider>
              <PullProvider>
                <App />
              </PullProvider>
            </LanguageProvider>
          </MemoryRouter>
        </AuthProvider>
      </ThemeProvider>,
    ),
  );
  for (let i = 0; i < 400 && !ready(); i++) await act(() => new Promise((r) => setTimeout(r, 10)));
  expect(ready(), document.body.textContent ?? '').toBeTruthy();
}

/** The small month: from its days' names to its last week. */
const small = () => host.querySelector('[aria-label="Small calendar: next month"]')?.closest('div')?.parentElement;
const smallTitle = () => small()!.querySelector('span')!.textContent;
const title = () => host.querySelector('h1')!.textContent;
/** The week's names of days, over the hours. */
const header = () => host.querySelector('[role="group"][aria-label="Hours"]')!.parentElement!.firstElementChild!;
const month = () => [...host.querySelectorAll('[data-day]')];

const button = (name: string, within: Element = host) => [...within.querySelectorAll('button')].find((b) => b.textContent === name || b.getAttribute('aria-label') === name)!;
const click = (name: string) => act(async () => button(name).click());
/** Clicks a day of the small month: "October 14". */
const day = (name: string, within: Element = small()!) => [...within.querySelectorAll('button')].find((b) => new RegExp(`\\b${name}\\b`).test(b.getAttribute('aria-label') ?? ''))!;
const clickDay = (name: string) => act(async () => day(name).click());

const numbers = (els: Element[]) => els.map((e) => e.textContent!.replace(/\D/g, ''));
/** The days with the clicked mark, and today's, as numbers. */
const clickedIn = (el: Element) => numbers([...el.querySelectorAll('.bg-label')]);
const todayIn = (el: Element) => {
  const els = [...el.querySelectorAll('[class*="accent-600"]')];
  return els.map((e) => `${numbers([e])[0]} ${e.className.includes(TODAY_ALONE) && !e.className.includes('shadow-[') ? 'filled' : e.className.includes('shadow-[') ? 'clicked' : 'ring'}`);
};
/** The days under each band. */
const bands = (el: Element = host) => [...el.querySelectorAll('[data-band]')].map((b) => numbers([...b.parentElement!.querySelectorAll('button')]).join(' '));

let time = 1000;
/** Two fingers sideways, on the calendar: `px` for each event, 8 ms apart. */
const swipe = (px: number[]) =>
  act(() => {
    time += 1000;
    for (const deltaX of px) {
      const e = new WheelEvent('wheel', { deltaX, bubbles: true, cancelable: true });
      Object.defineProperty(e, 'timeStamp', { value: (time += 8) });
      host.querySelector('section[aria-label="Calendar"]')!.dispatchEvent(e);
    }
  });
const settled = () => act(() => new Promise((r) => setTimeout(r, 300)));

describe('what the calendar marks in a week', () => {
  it('is the week and today, and never a day that a swipe, an arrow or Today went to', async () => {
    await show('/calendar?view=week');
    const thisWeek = () => {
      expect(bands()).toEqual(['5 6 7 8 9 10 11']);
      expect([...clickedIn(small()!), ...clickedIn(header())]).toEqual([]);
      expect([todayIn(small()!), todayIn(header())]).toEqual([['7 filled'], ['7 filled']]);
    };
    const nextWeek = () => {
      expect(bands()).toEqual(['12 13 14 15 16 17 18']);
      expect([...clickedIn(small()!), ...clickedIn(header())]).toEqual([]);
      expect([todayIn(small()!), todayIn(header())]).toEqual([['7 filled'], []]);
    };
    thisWeek();
    await click('Next week');
    nextWeek();
    await click('Today');
    thisWeek();
    swipe([3, 8, 7, 14, 12, 24, 29, 25, 33]);
    await settled();
    nextWeek();
  }, 20_000);

  it('is the clicked day too, until the week turns', async () => {
    await show('/calendar?view=week');
    await clickDay('October 14');
    expect([clickedIn(small()!), clickedIn(header())]).toEqual([['14'], ['14']]);
    expect(todayIn(small()!)).toEqual(['7 ring']);
    expect(bands()).toEqual(['12 13 14 15 16 17 18']);
    expect(day('October 14').getAttribute('aria-pressed')).toBe('true');
    await click('Next week');
    expect([clickedIn(small()!), clickedIn(header())]).toEqual([[], []]);
    expect(small()!.querySelector('[aria-pressed="true"]')).toBeNull();
    expect(todayIn(small()!)).toEqual(['7 filled']);
  }, 20_000);

  it('stays as it was while the week follows the fingers, and when it springs back', async () => {
    await show('/calendar?view=week');
    await clickDay('October 9');
    const now = () => [title(), small()!.innerHTML, header().innerHTML];
    const before = now();
    swipe([2, 3, 4, 4, 4, 3]);
    expect(now()).toEqual(before);
    await settled();
    expect(now()).toEqual(before);
  }, 20_000);

  it.each([
    ['2026-11-01', '26 27 28 29 30 31 1'],
    ['2026-09-28', '28 29 30 1 2 3 4'],
  ])('belongs to the month most of its days are in, with the band over the dimmed ones (%s)', async (date, days) => {
    await show(`/calendar?view=week&date=${date}`);
    expect([title(), smallTitle()]).toEqual(['October 2026', 'October 2026']);
    expect(bands()).toEqual([days]);
  }, 20_000);

  it('brings the small month back when the calendar moves, also to where it already is', async () => {
    await show('/calendar?view=week');
    await click('Small calendar: next month');
    await click('Small calendar: next month');
    expect([smallTitle(), title(), bands()]).toEqual(['December 2026', 'October 2026', []]);
    await click('Today');
    expect([smallTitle(), bands()]).toEqual(['October 2026', ['5 6 7 8 9 10 11']]);
  }, 20_000);
});

describe('what the calendar marks in the other views', () => {
  it('has nothing on the 1st after an arrow in Month, and a day once it is clicked', async () => {
    await show('/calendar');
    await click('Next month');
    expect(title()).toBe('November 2026');
    expect(month().filter((d) => /(^| )bg-fill( |$)/.test(d.className))).toEqual([]);
    expect([clickedIn(host), bands()]).toEqual([[], []]);
    const cell = month().find((d) => d.getAttribute('data-day') === '2026-11-17')!;
    await act(async () => (cell as HTMLElement).click());
    expect(cell.className).toMatch(/(^| )bg-fill( |$)/);
    expect(clickedIn(cell)).toEqual(['17']);
    expect(clickedIn(small()!)).toEqual(['17']);
    expect(title()).toBe('November 2026');
    await click('Week'); // the clicked day goes along
    expect(clickedIn(header())).toEqual(['17']);
  }, 20_000);

  it('has today and the clicked day on the small month’s dimmed days, and once in Year', async () => {
    vi.setSystemTime(new Date(2026, 9, 28, 11));
    await show('/calendar');
    await click('Next month');
    expect(todayIn(small()!)).toEqual(['28 filled']);
    expect(day('October 28').getAttribute('aria-current')).toBe('date');
    await click('Year');
    const year = [...host.querySelectorAll('section[aria-label="Calendar"] .gap-x-8')][0];
    expect(todayIn(year)).toEqual(['28 filled']);
    expect(year.querySelectorAll('[aria-current="date"]')).toHaveLength(1);
    expect(bands()).toEqual([]);
  }, 20_000);

  it('comes back from Month to the same week, and opens a Day in it', async () => {
    await show('/calendar?view=week&date=2026-11-01');
    await click('Month');
    expect(title()).toBe('October 2026');
    await click('Week');
    expect(bands()).toEqual(['26 27 28 29 30 31 1']);
    await click('Day');
    expect(title()).toBe('October 26, 2026');
    await click('Week');
    await click('Today');
    await click('Day');
    expect(title()).toBe('October 7, 2026');
  }, 20_000);

  it('has the day on screen in Day, which is not a clicked one back in Week', async () => {
    await show('/calendar?view=day');
    expect(todayIn(small()!)).toEqual(['7 clicked']);
    await click('Next day');
    expect([clickedIn(small()!), todayIn(small()!), bands()]).toEqual([['8'], ['7 ring'], []]);
    await click('Week');
    expect([...clickedIn(small()!), ...clickedIn(header())]).toEqual([]);
    expect(bands()).toEqual(['5 6 7 8 9 10 11']);
  }, 20_000);

  it('finds the clicked day again with the history entry', async () => {
    await show({ pathname: '/calendar', search: '?view=week&date=2026-10-14', state: { clicked: '2026-10-14' } });
    expect(clickedIn(header())).toEqual(['14']);
  }, 20_000);

  it('has no clicked day from an address alone', async () => {
    await show('/calendar?view=week&date=2026-10-14');
    expect(clickedIn(header())).toEqual([]);
  }, 20_000);
});

it('starts a new event on the first day of the week on screen, or on today', async () => {
  await show('/calendar?view=week');
  const starts = async () => {
    for (let i = 0; i < 400 && !button('New event'); i++) await act(() => new Promise((r) => setTimeout(r, 10)));
    await click('New event');
    const value = document.querySelector<HTMLInputElement>('[role="dialog"] input[type="date"]')!.value;
    await act(async () => void document.querySelector('[role="dialog"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    return value;
  };
  expect(await starts()).toBe('2026-10-07');
  swipe([3, 8, 7, 14, 12, 24, 29, 25, 33]);
  await settled();
  expect(await starts()).toBe('2026-10-12');
}, 20_000);

it('has one band behind two days on a phone, and no day marked as clicked', async () => {
  stubPhone();
  localStorage.setItem('courseline.calendar.phone', JSON.stringify({ day: 'multi' }));
  const strip = () => [...host.querySelectorAll('[data-band]')].find((b) => !b.closest('[inert]'));
  await show('/calendar?view=day&date=2026-10-07', strip);
  const week = strip()!.parentElement!;
  expect(week.querySelectorAll('[data-band]')).toHaveLength(1);
  expect(clickedIn(week)).toEqual([]);
  expect(todayIn(week)).toEqual(['7 filled']);
  expect(parseFloat((strip() as HTMLElement).style.left)).toBeCloseTo((2 / 7) * 100);
  expect(parseFloat((strip() as HTMLElement).style.width)).toBeCloseTo((2 / 7) * 100);
}, 20_000);
