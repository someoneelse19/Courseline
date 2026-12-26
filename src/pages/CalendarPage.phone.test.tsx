import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { AuthProvider } from '../context/AuthContext';
import { LanguageProvider } from '../context/LanguageContext';
import { PullProvider } from '../context/PullContext';
import { ThemeProvider } from '../context/ThemeContext';
import { FADED_NAME } from '../lib/assignmentState';
import { dateKey } from '../lib/calendar';
import { installFetch, json, type Call } from '../test/fakeFetch';
import { forgetUnsent } from '../lib/unsent';
import { stubPhone } from '../test/phoneScreen';
import { answer, question } from '../test/question';

// The phone calendar (components/PhoneCalendar), through the app, on a phone-size screen against a fake Canvas.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const now = new Date();
const today = dateKey(now);
const at = (hour: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour).toISOString();
/** In October 2020, away from the others. */
const midnight = (day: number) => new Date(2020, 9, day).toISOString();
const path = (c: Call) => c.url.pathname.replace(/^\/canvas-proxy/, '');
const method = (c: Call) => c.init?.method ?? 'GET';

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
let calls: Call[];
let where = '';
let noCourses = false;
let screen: ReturnType<typeof stubPhone>;
function Where() {
  const { pathname, search } = useLocation();
  where = pathname + search;
  return null;
}

beforeEach(() => {
  localStorage.clear();
  noCourses = false;
  localStorage.setItem('courseline.credentials', JSON.stringify({ baseUrl: 'https://school.test', token: 'T' }));
  localStorage.setItem('courseline.welcome', 'done');
  localStorage.setItem('theme', 'light');
  screen = stubPhone();
  ({ calls } = installFetch((c) => {
    const p = path(c);
    if (p === '/api/v1/users/self/profile') return json({ id: 42, name: 'Sam Student', short_name: 'Sam' });
    if (p === '/api/v1/courses') return json(noCourses ? [] : [{ id: 1, name: 'Biology', enrollments: [] }]);
    if (p === '/api/v1/courses/1/assignments') return json([{ id: 5, course_id: 1, name: 'Lab report', due_at: at(23), points_possible: 10 }]);
    if (p === '/api/v1/appointment_groups') return json([]);
    if (p === '/api/v1/users/self/groups') return json([]);
    if (p === '/api/v1/calendar_events' && method(c) === 'GET')
      return json(
        c.url.searchParams.get('undated') === 'true'
          ? []
          : [
              { id: 300, title: 'Study group', start_at: at(12), end_at: at(13), context_code: 'user_42', location_name: 'Library' },
              { id: 301, title: 'Lecture', start_at: at(9), end_at: at(10), context_code: 'course_1' },
              { id: 303, title: 'Field trip', start_at: midnight(5), end_at: midnight(8), context_code: 'course_1' },
              { id: 304, title: 'Open day', start_at: midnight(5), end_at: midnight(6), context_code: 'course_1' },
            ],
      );
    if (p === '/api/v1/calendar_events' && method(c) === 'POST') return json({ id: 302, ...JSON.parse(String(c.init?.body)).calendar_event });
    if (p.startsWith('/api/v1/calendar_events/')) return json({ id: 1 });
    if (p === '/api/v1/planner_notes') return json([]);
    return undefined;
  }));
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  forgetUnsent(null); // a form left open keeps what is typed
  vi.unstubAllGlobals();
});

const show = (address = '/calendar') =>
  act(async () =>
    root.render(
      <ThemeProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={[address]}>
            <Where />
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
const text = () => document.body.textContent ?? '';
async function until(test: () => unknown, what: string) {
  for (let i = 0; i < 400; i++) {
    if (test()) return;
    await act(() => new Promise((r) => setTimeout(r, 10)));
  }
  throw new Error(`Never: ${what}. The page says: ${text()}`);
}
/** The first control outside the pages out of sight whose label or text starts like this. */
const find = (name: string) => [...document.querySelectorAll<HTMLElement>('button')].find((b) => !(b.parentElement?.closest('[inert]') ?? false) && (b.getAttribute('aria-label') ?? b.textContent ?? '').startsWith(name));
const click = async (name: string) => {
  await until(() => find(name), `a button “${name}”`);
  await act(async () => find(name)!.click());
};
const field = (label: string) => [...document.querySelectorAll<HTMLInputElement>('[role=dialog] input')].find((i) => (i.getAttribute('aria-label') ?? i.closest('label')?.textContent) === label)!;
const type = (label: string, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field(label), value);
    field(label).dispatchEvent(new Event('input', { bubbles: true }));
  });
const sheet = () => document.querySelector('[role=dialog]');
const todayLabel = now.toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' });

describe('the calendar on a phone', () => {
  it('keeps the page’s padding around the link to choose courses', async () => {
    noCourses = true;
    await show('/calendar');
    await until(() => text().includes('No courses to show.'), 'the card without courses');
    const link = [...host.querySelectorAll('main a')].find((a) => a.textContent === 'Choose your courses')!;
    expect(link.closest('.rounded-xl')!.parentElement!.className).toBe('p-4');
  }, 15_000);

  it.each([
    // Nothing scrolls here: the months stay at the first one, a whole number of years ago.
    ['month', '', now.toLocaleDateString('en', { month: 'long' })],
    ['day', 'timeline', new Date(2020, 9, 6).toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })],
    ['day', 'multi', 'Tuesday, October 6, Wednesday, October 7'],
    ['day', 'list', 'Calendar'],
    ['year', '', 'Calendar'],
    ['search', '', 'Search the calendar'],
    ['day&open=e999', '', 'Calendar'], // no longer on the calendar
  ])('has one title for the page: %s %s', async (view, day, title) => {
    if (day) localStorage.setItem('courseline.calendar.phone', JSON.stringify({ day }));
    await show(`/calendar?view=${view}&date=2020-10-06`);
    await until(() => host.querySelector('main h1'), 'a title');
    expect([...host.querySelectorAll('h1')].map((h) => h.textContent)).toEqual([title]);
  });

  it('goes from the month to a day, to an event, and back out', async () => {
    await show();
    await until(() => find(todayLabel)?.getAttribute('aria-label')?.includes('3 items'), 'today with its three items');
    await click(todayLabel);
    expect(where).toBe(`/calendar?view=day&date=${today}`);
    await click('Study group');
    expect(where).toContain('open=e300');
    await until(() => host.querySelector('main h1')?.textContent === 'Study group', 'the event’s name as the title');
    expect(host.querySelectorAll('h1')).toHaveLength(1);
    await until(() => text().includes('Library') && find('Edit') && find('Delete'), 'the event with its actions');
    await click('Back');
    expect(where).toBe(`/calendar?view=day&date=${today}`);
    await click(now.toLocaleDateString('en', { month: 'long' }));
    expect(where).toBe('/calendar');
    await click(String(now.getFullYear()));
    expect(where).toContain('view=year');
  }, 20_000);

  it.each([
    ['e303', 'Field trip', 'Mon, Oct 5, 2020 – Wed, Oct 7, 2020'],
    ['e304', 'Open day', 'Monday, October 5, 2020'],
  ])('gives the days of an event that lasts whole days, not midnights (%s)', async (key, title, days) => {
    await show(`/calendar?view=day&date=2020-10-05&open=${key}`);
    await until(() => text().includes(title) && text().includes('2020'), 'its details');
    expect(text()).toContain(days);
    expect(text()).toContain('All day');
    expect(text()).not.toContain('12:00');
  }, 20_000);

  it.each([
    ['a past day gray', '2020-10-05', 'Open day', true],
    ['today not gray', today, 'Study group', false],
  ])('in a list, shows %s, and at full strength', async (_, day, title, gray) => {
    localStorage.setItem('courseline.calendar.phone', JSON.stringify({ day: 'list' }));
    await show(`/calendar?view=day&date=${day}`);
    await until(() => find(title), title);
    const name = [...find(title)!.querySelectorAll('span')].find((s) => s.textContent === title && !s.children.length)!;
    expect(name.classList.contains(FADED_NAME)).toBe(gray);
    expect(find(title)!.className).not.toContain('opacity');
  }, 20_000);

  it('opens an assignment on its own screen', async () => {
    await show(`/calendar?view=day&date=${today}`);
    await click('Lab report');
    expect(where).toBe('/courses/1/assignments/5');
  }, 20_000);

  it('adds an event, keeping its length when the start moves', async () => {
    await show(`/calendar?view=day&date=${today}`);
    await click('New event');
    await type('Event title', 'Dentist');
    await type('Ends', '23:59');
    await type('Starts', '08:00');
    await type('Ends', '09:30');
    await type('Starts', '10:00');
    expect(field('Ends').value).toBe('11:30');
    for (const passing of ['', '08:00', '23:00', '10:00']) await type('Starts', passing); // as it is typed
    expect(field('Ends').value).toBe('11:30');
    await click('Add event');
    await until(() => !document.querySelector('[role=dialog]'), 'the sheet closed');
    const sent = calls.find((c) => method(c) === 'POST' && path(c) === '/api/v1/calendar_events')!;
    expect(JSON.parse(String(sent.init!.body)).calendar_event).toMatchObject({ title: 'Dentist', context_code: 'user_42', start_at: at(10) });
  }, 20_000);

  it('hides a calendar, and remembers the view', async () => {
    await show(`/calendar?view=day&date=${today}`);
    await click('Lecture');
    await click('Back');
    await click('Calendars');
    // The names and headings of the computer's list.
    expect([...document.querySelectorAll('[role=dialog] h3, [role=dialog] [role=checkbox]')].map((e) => e.textContent)).toEqual(['Courses', 'Biology', 'Personal', 'My events', 'Notes']);
    await click('Biology');
    await click('Close');
    await until(() => !find('Lecture'), 'the course’s event hidden');
    expect(find('Study group')).toBeTruthy();
    expect(JSON.parse(localStorage.getItem('courseline.calendar.hidden')!)).toEqual(['course_1']);

    await click('View');
    await act(async () => [...document.querySelectorAll<HTMLElement>('[role=menuitemradio]')].find((m) => m.textContent === 'List')!.click());
    expect(JSON.parse(localStorage.getItem('courseline.calendar.phone')!).day).toBe('list');
  }, 20_000);

  it('finds an event by its place', async () => {
    await show(`/calendar?view=search&date=${today}&q=library`);
    await until(() => find('Study group'), 'the event found by its place');
  }, 20_000);

  it('asks before dropping what was typed in a sheet, and not when nothing was', async () => {
    const press = (target: Element) => act(async () => void target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })));
    const escape = () => act(async () => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    await show(`/calendar?view=day&date=${today}`);
    await click('New event');
    await click('Close');
    expect(sheet()).toBeNull();
    await click('New event');
    await press(sheet()!.parentElement!);
    expect(sheet()).toBeNull();
    expect(question()).toBeNull();

    await click('New event');
    await type('Event title', 'Dentist');
    await press(sheet()!.parentElement!); // outside: nothing, not even a question
    expect(question()).toBeNull();
    await click('Close');
    await answer('Keep working');
    await escape();
    await answer('Keep working');
    expect(field('Event title').value).toBe('Dentist');
    await click('Close');
    await answer('Discard');
    expect(sheet()).toBeNull();
  }, 20_000);

  it('keeps what was typed when going between Event and Note', async () => {
    await show(`/calendar?view=day&date=${today}`);
    await click('New event');
    await type('Event title', 'Dentist');
    await type('Location (optional)', 'Main street');
    await click('Note');
    expect(field('Note').value).toBe('Dentist');
    await click('Close');
    await answer('Keep working');
    expect(sheet()).not.toBeNull();
    await click('Event');
    expect(field('Location (optional)').value).toBe('Main street');
  }, 20_000);

  it('stays the phone’s while an event is being written in it and the phone is turned', async () => {
    await show(`/calendar?view=day&date=${today}`);
    await click('New event');
    await type('Event title', 'Dentist');
    await screen.turn(true);
    expect(field('Event title').value).toBe('Dentist');
    await click('Close');
    await answer('Discard');
    await until(() => !find('Search the calendar'), 'the wide calendar, once the sheet has gone');
    await screen.turn(false);
    await until(() => find('Search the calendar'), 'the phone’s again');
  }, 20_000);
});
