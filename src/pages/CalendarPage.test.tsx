import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { AuthProvider } from '../context/AuthContext';
import { LanguageProvider } from '../context/LanguageContext';
import { PullProvider } from '../context/PullContext';
import { ThemeProvider } from '../context/ThemeContext';
import { installFetch, json, type Call } from '../test/fakeFetch';
import { choose, dropdown } from '../test/select';
import { dateKey } from '../lib/calendar';
import { forgetUnsent } from '../lib/unsent';
import { answer, question } from '../test/question';
import { stubWidth } from '../test/phoneScreen';

// The calendar page against a fake Canvas: its views, the list of calendars, an item's details, personal events (add,
// edit, delete), sign-up slots (reserve, cancel a booking) and the calendar feed button.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const at = (dayOffset: number, hour: number, minute = 0) => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + dayOffset, hour, minute).toISOString();
};

const sheet = () => ({
  id: 9,
  title: 'Office hours',
  html_url: 'https://school.test/appointment_groups/9',
  max_appointments_per_participant: 2,
  appointments: [
    { id: 1, title: '', start_at: at(1, 10), end_at: at(1, 10, 30), context_code: 'course_1', available_slots: 2 },
    { id: 2, title: '', start_at: at(0, 8), end_at: at(0, 8, 30), context_code: 'course_1', reserved: true, child_events: [{ id: 20, own_reservation: true }] },
  ],
});
const personal: { id: number; title: string; start_at: string; end_at: string; context_code: string; location_name: string; html_url: string; series_uuid?: string } = {
  id: 300,
  title: 'Study group',
  start_at: at(0, 12),
  end_at: at(0, 13),
  context_code: 'user_42',
  html_url: 'https://school.test/calendar?event_id=300',
  location_name: 'Library',
};

const path = (c: Call) => c.url.pathname.replace(/^\/canvas-proxy/, '');
/** Sheets to answer with instead of the usual one; the student's group in set 5. */
let sheets: object[] | null = null;
/** The course's assignments. */
let work: object[] = [];
let groupsInSet = false;
/** Set: the course's work fails to load, or waits for `release`; the same for the courses. */
let workFails = false;
let eventsFail = false;
let coursesWait: Promise<void> | null = null;
const method = (c: Call) => c.init?.method ?? 'GET';
const body = (c: Call) => JSON.parse(String(c.init?.body ?? '{}'));

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
let calls: Call[];

let notes: object[] = [];
beforeEach(() => {
  notes = [];
  localStorage.clear();
  localStorage.setItem('courseline.credentials', JSON.stringify({ baseUrl: 'https://school.test', token: 'T' }));
  localStorage.setItem('courseline.welcome', 'done'); // past the first run
  localStorage.setItem('theme', 'light');
  ({ calls } = installFetch((c) => {
    const p = path(c);
    if (p === '/api/v1/users/self/profile') return json({ id: 42, name: 'Sam Student', short_name: 'Sam', calendar: { ics: 'https://school.test/feeds/calendars/user_abc.ics' } });
    if (p === '/api/v1/courses' && coursesWait) return coursesWait.then(() => json([{ id: 1, name: 'Biology', enrollments: [] }]));
    if (p === '/api/v1/courses') return json([{ id: 1, name: 'Biology', enrollments: [] }]);
    if (workFails && (p === '/api/v1/courses/1/assignments' || p === '/api/v1/planner/items')) return json({ errors: [{ message: 'Broken' }] }, { status: 400 });
    if (p === '/api/v1/courses/1/assignments') return json(work);
    if (p === '/api/v1/appointment_groups') return json(sheets ?? [sheet()]);
    if (p === '/api/v1/users/self/groups') return json([{ id: 7, name: 'Lab team', course_id: 1, context_type: 'Course', ...(groupsInSet ? { group_category_id: 5 } : {}) }]);
    if (p === '/api/v1/calendar_events' && method(c) === 'GET' && c.url.searchParams.get('undated') === 'true')
      return json(c.url.searchParams.getAll('context_codes[]').includes('group_7') ? [{ id: 400, title: 'Pick a project topic', start_at: null, end_at: null, context_code: 'group_7' }] : []);
    if (p === '/api/v1/calendar_events' && method(c) === 'GET' && eventsFail) return json({ errors: [{ message: 'Broken' }] }, { status: 400 });
    if (p === '/api/v1/calendar_events' && method(c) === 'GET')
      return json([
        ...(c.url.searchParams.getAll('context_codes[]').includes('user_42') ? [personal] : []),
        ...(c.url.searchParams.getAll('context_codes[]').includes('group_7') ? [{ id: 401, title: 'Team meeting', start_at: at(0, 15), end_at: at(0, 16), context_code: 'group_7' }] : []),
      ]);
    if (p === '/api/v1/calendar_events' && method(c) === 'POST') return json({ id: 301, ...body(c).calendar_event });
    if (p.startsWith('/api/v1/calendar_events/')) return json({ id: 1 });
    if (p === '/api/v1/planner_notes') return json(method(c) === 'POST' ? { id: 1, ...body(c) } : notes);
    if (p.startsWith('/api/v1/planner_notes/')) return json({ id: 55 });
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

const show = (path = '/calendar') =>
  act(async () =>
    root.render(
      <ThemeProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={[path]}>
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

// Details and forms open in a popover, outside the page's own element.
const page = () => document.body.textContent ?? '';
async function until(...texts: string[]) {
  for (let i = 0; i < 400; i++) {
    if (texts.every((x) => page().includes(x))) return;
    await act(() => new Promise((r) => setTimeout(r, 10)));
  }
  throw new Error(`Never showed ${JSON.stringify(texts)}. The page says: ${page()}`);
}
const button = (name: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === name || b.getAttribute('aria-label') === name)!;
const click = (name: string) => act(async () => button(name).click());
/** Opens an item of the calendar by its name. */
const openItem = (title: string) => act(async () => [...document.querySelectorAll<HTMLButtonElement>('[data-item]')].find((b) => b.textContent?.startsWith(title))!.click());
const popover = () => document.querySelector('[role="dialog"]');
const type = (label: string, value: string) =>
  act(async () => {
    const input = document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
const sent = (m: string, p: string) => calls.filter((c) => method(c) === m && path(c) === p);

describe('calendar sign-up slots', () => {
  it('lists open slots, reserves one after a confirm, and cancels the student’s booking from its details', async () => {
    await show();
    await until('Sign-up slots', 'Office hours', 'Reserve', '2 left');
    await click('Reserve');
    await answer('Reserve');
    await until('Sign-up slots');
    expect(sent('POST', '/api/v1/calendar_events/1/reservations')).toHaveLength(1);

    await openItem('Office hours');
    await until('Your booking');
    await click('Cancel booking');
    await answer('Cancel booking');
    expect(popover()).toBeNull();
    // The booking (child event 20) is what is deleted, not the slot.
    expect(sent('DELETE', '/api/v1/calendar_events/20')).toHaveLength(1);
  }, 15_000);

  it('does not reserve when the confirm is declined', async () => {
    await show();
    await until('Reserve');
    await click('Reserve');
    await answer('Cancel');
    expect(calls.some((c) => path(c).endsWith('/reservations'))).toBe(false);
  }, 15_000);

  it('gives all the days of a slot of several whole ones: in the list, when booked, and in the question', async () => {
    const day = (offset: number, year?: 'numeric') => new Date(at(offset, 12)).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year });
    const days = (from: number, to: number) => `${day(from, 'numeric')} – ${day(to, 'numeric')}`;
    const [open, booked] = sheet().appointments;
    sheets = [{ ...sheet(), appointments: [{ ...open, start_at: at(1, 0), end_at: at(4, 0) }, { ...open, id: 3, start_at: at(6, 0), end_at: at(7, 0) }, { ...booked, start_at: at(8, 0), end_at: at(10, 0) }] }];
    try {
      await show();
      await until(`${days(1, 3)} · All day`, `${day(6)} · All day`, `Booked: ${days(8, 9)} All day`);
      await click('Reserve');
      expect(await answer('Cancel')).toContain(`on ${days(1, 3)}, All day?`);
    } finally {
      sheets = null;
    }
  }, 15_000);
});

describe('calendar personal events', () => {
  it('adds, edits and deletes the student’s own events', async () => {
    await show();
    await until('Study group');

    await click('New event');
    await type('Event title', 'Dentist');
    await type('Location (optional)', 'Clinic');
    await click('Add event');
    expect(popover()).toBeNull();
    const [created] = sent('POST', '/api/v1/calendar_events');
    expect(body(created).calendar_event).toMatchObject({ context_code: 'user_42', title: 'Dentist', location_name: 'Clinic', all_day: false });

    await openItem('Study group');
    expect(popover()!.textContent).toContain('Library');
    await click('Edit');
    expect(document.querySelector<HTMLInputElement>('input[aria-label="Event title"]')!.value).toBe('Study group');
    await type('Event title', 'Study group (moved)');
    await click('Save');
    expect(popover()).toBeNull();
    expect(body(sent('PUT', '/api/v1/calendar_events/300')[0]).calendar_event.title).toBe('Study group (moved)');

    await openItem('Study group');
    await click('Delete');
    expect(await answer('Delete')).toContain('Study group');
    expect(sent('DELETE', '/api/v1/calendar_events/300')).toHaveLength(1);
  }, 15_000);

  it('adds a note on the selected day', async () => {
    await show();
    await until('Study group');
    await click('New event');
    await click('Note');
    await type('Note', 'Buy a lab coat');
    await click('Add note');
    expect(popover()).toBeNull();
    const [created] = sent('POST', '/api/v1/planner_notes');
    expect(body(created)).toMatchObject({ title: 'Buy a lab coat', todo_date: at(0, 12) });
  }, 15_000);

  it('changes a note from its details', async () => {
    notes = [{ id: 55, title: 'Buy goggles', todo_date: at(0, 12), course_id: 1 }];
    await show();
    await until('Buy goggles');
    await openItem('Buy goggles');
    await click('Edit');
    await type('Note', 'Buy gloves');
    await click('Save');
    expect(popover()).toBeNull();
    const [changed] = sent('PUT', '/api/v1/planner_notes/55');
    expect(body(changed)).toMatchObject({ title: 'Buy gloves', todo_date: at(0, 12), course_id: 1 });
  }, 15_000);

  it('adds a weekly series and an all-day event, and asks which of a series to delete', async () => {
    personal.series_uuid = 'series-1';
    try {
      await show();
      await until('Study group');

      await click('New event');
      await type('Event title', 'Reading group');
      await choose(dropdown('Repeats')!, 'Every week');
      await click('Add event');
      expect(body(sent('POST', '/api/v1/calendar_events')[0]).calendar_event).toMatchObject({ title: 'Reading group', rrule: 'FREQ=WEEKLY;INTERVAL=1;COUNT=8' });

      await click('New event');
      await type('Event title', 'Field trip');
      await act(async () => [...document.querySelectorAll('label')].find((l) => l.textContent === 'All day')!.querySelector('input')!.click());
      expect(document.querySelector('input[aria-label="Starts"]')).toBeNull();
      await click('Add event');
      expect(body(sent('POST', '/api/v1/calendar_events')[1]).calendar_event).toMatchObject({ title: 'Field trip', all_day: true });

      await openItem('Study group');
      await until('Repeats');
      await click('Delete');
      await answer('All in the series');
      const [deleted] = sent('DELETE', '/api/v1/calendar_events/300');
      expect(deleted.url.searchParams.get('which')).toBe('all');
    } finally {
      delete personal.series_uuid;
    }
  }, 15_000);
});

describe('a new event on a computer', () => {
  const at$ = (label: string) => document.querySelector<HTMLInputElement>(`[role=dialog] input[aria-label="${label}"]`)!.value;

  it('starts at the next full hour, and another start keeps its length', async () => {
    await show();
    await until('Study group');
    const hour = Math.min(23, new Date().getHours() + 1);
    const two = (n: number) => String(n).padStart(2, '0');
    await click('New event');
    expect([at$('Starts'), at$('Ends')]).toEqual([`${two(hour)}:00`, hour === 23 ? '23:59' : `${two(hour + 1)}:00`]);
    await type('Starts', '08:00');
    await type('Ends', '09:30');
    await type('Starts', '10:15');
    expect(at$('Ends')).toBe('11:45');
    // What the field says while a time is typed in it: empty, and 11 PM on the way to 11 AM.
    for (const passing of ['', '08:00', '23:00', '11:00']) await type('Starts', passing);
    expect(at$('Ends')).toBe('12:30');
  }, 15_000);

  it('starts at the hour that was double clicked in the day', async () => {
    await show('/calendar?view=day');
    await until('Study group');
    const grid = host.querySelector<HTMLElement>('[data-day][role=group]')!;
    await act(async () => void grid.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientY: 0 })));
    expect([at$('Starts'), at$('Ends')]).toEqual(['00:00', '01:00']);
  }, 15_000);
});

describe('what the calendar on a computer shares with the phone’s', () => {
  const results = () => host.querySelector('aside[aria-label="Search the calendar"]');
  const found = () => [...results()!.querySelectorAll('[data-item]')].map((b) => b.getAttribute('data-item'));
  const tick = (label: string) => act(async () => [...host.querySelectorAll('label')].find((l) => l.textContent === label)!.querySelector('input')!.click());
  const lab = (id: number, name: string, done: boolean) => ({ id, name, course_id: 1, due_at: at(0, 20), submission_types: ['online_upload'], points_possible: 5, html_url: '', submission: { workflow_state: done ? 'submitted' : 'unsubmitted', submitted_at: done ? at(0, 9) : null } });
  afterEach(() => {
    work = [];
    eventsFail = false;
  });

  it('finds by name or place, goes to the day and opens the details beside the result', async () => {
    await show('/calendar?view=week&date=2020-01-15');
    await until('January 2020');
    expect(results()).toBeNull();
    await type('Search the calendar', 'library');
    await until('Study group');
    expect(found()).toEqual(['e300']);
    await act(async () => results()!.querySelector<HTMLElement>('[data-item]')!.click());
    await until('Edit');
    expect(popover()!.textContent).toContain('Library');
    expect(host.querySelector(`[role=group][data-day="${dateKey(new Date())}"]`)!.textContent).toContain('Study group');
    // Escape closes the details first, then the search.
    const escape = () => act(async () => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    await escape();
    expect([popover(), !!results()]).toEqual([null, true]);
    await escape();
    expect(results()).toBeNull();
  }, 15_000);

  it('says when nothing is found', async () => {
    await show();
    await until('Study group');
    await type('Search the calendar', 'zebra');
    await until('Nothing found for “zebra”.');
  }, 15_000);

  it('says that the events did not load, not that nothing was found', async () => {
    eventsFail = true;
    await show();
    await until('Sign-up slots');
    await type('Search the calendar', 'library');
    for (let i = 0; i < 400 && !results()!.textContent!.includes('Broken'); i++) await act(() => new Promise((r) => setTimeout(r, 10)));
    expect(results()!.textContent).toContain('Broken');
    expect(page()).not.toContain('Nothing found');
  }, 15_000);

  const searchField = () => host.querySelector<HTMLInputElement>('input[aria-label="Search the calendar"]')!;
  const panel = () => host.querySelector('aside[aria-label="Details"]')!;

  it('on an upright tablet is an icon that opens the field, until it is empty and left, or Escape', async () => {
    stubWidth(820);
    const icon = () => host.querySelector<HTMLElement>('button[aria-label="Search the calendar"]');
    const escape = () => act(async () => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    await show();
    await until('Study group');
    expect(searchField()).toBeNull();
    await act(async () => icon()!.click());
    expect([document.activeElement === searchField(), icon()]).toEqual([true, null]);
    act(() => searchField().blur());
    expect(searchField()).toBeNull();
    await act(async () => icon()!.click());
    await type('Search the calendar', 'library');
    act(() => searchField().blur());
    expect([searchField().value, !!results()]).toEqual(['library', true]); // a search in progress stays
    act(() => searchField().focus());
    await type('Search the calendar', '');
    expect(document.activeElement).toBe(searchField()); // emptied, but still in use
    await escape();
    expect([searchField(), document.activeElement === icon()]).toEqual([null, true]);
  }, 15_000);

  it('keeps the focus from the first letter on, with an item open in the day’s side panel', async () => {
    await show('/calendar?view=day');
    await until('Study group');
    await openItem('Study group');
    expect(panel().textContent).toContain('Library');
    act(() => searchField().focus());
    for (const text of ['l', 'li']) {
      await type('Search the calendar', text);
      expect([document.activeElement === searchField(), searchField().value, popover()]).toEqual([true, text, null]);
    }
  }, 15_000);

  it('asks before a search takes the place of an event being edited in the side panel', async () => {
    await show('/calendar?view=day');
    await until('Study group');
    await openItem('Study group');
    await click('Edit');
    await type('Event title', 'Half typed');
    await type('Search the calendar', 'l');
    await answer('Keep working');
    expect([searchField().value, panel().querySelector<HTMLInputElement>('input[aria-label="Event title"]')!.value]).toEqual(['', 'Half typed']);
    await type('Search the calendar', 'l');
    await answer('Discard');
    expect([searchField().value, document.querySelector('input[aria-label="Event title"]')]).toEqual(['l', null]);
  }, 15_000);

  it('leaves an event that is being edited where it is when the search is cleared', async () => {
    await show('/calendar?view=day');
    await until('Study group');
    await type('Search the calendar', 'library');
    for (let i = 0; i < 400 && !found().length; i++) await act(() => new Promise((r) => setTimeout(r, 10)));
    await act(async () => results()!.querySelector<HTMLElement>('[data-item]')!.click());
    await click('Edit');
    await type('Event title', 'Half typed');
    await type('Search the calendar', '');
    expect(results()).toBeNull();
    expect(popover()!.querySelector<HTMLInputElement>('input[aria-label="Event title"]')!.value).toBe('Half typed');
  }, 15_000);

  it('hides submitted work, on the calendar and in the search, as the phone would', async () => {
    work = [lab(1, 'Lab one', true), lab(2, 'Lab two', false)];
    await show('/calendar?view=day');
    await until('Lab one', 'Lab two');
    await tick('Show submitted work');
    expect(host.textContent).not.toContain('Lab one');
    await type('Search the calendar', 'biology lab');
    for (let i = 0; i < 200 && !found().length; i++) await act(() => new Promise((r) => setTimeout(r, 10))); // it loads its own months
    expect(found()).toEqual(['a2']);
    expect(JSON.parse(localStorage.getItem('courseline.calendar.phone')!).done).toBe(false);
  }, 15_000);

  it('hides and shows all calendars at once', async () => {
    await show();
    await until('Study group');
    await click('Hide all');
    expect(host.querySelector('[data-item]')).toBeNull();
    expect(JSON.parse(localStorage.getItem('courseline.calendar.hidden')!)).toEqual(['course_1', 'group_7', 'notes', 'user_42']);
    await click('Show all');
    expect(host.querySelector('[data-item="e300"]')).not.toBeNull();
    expect(JSON.parse(localStorage.getItem('courseline.calendar.hidden')!)).toEqual([]);
  }, 15_000);
});

describe('an event’s details on a computer', () => {
  it('have the year, Delete in red, and the link to Canvas that opens without asking', async () => {
    await show();
    await until('Study group');
    await openItem('Study group');
    expect(popover()!.textContent).toContain(String(new Date().getFullYear()));
    expect(button('Delete').className).toContain('text-red-');
    expect(button('Edit').className).not.toContain('text-red-');
    const link = popover()!.querySelector('a[target=_blank]');
    expect(link?.querySelector('[data-leave-label]')?.textContent).toBe('Open in Canvas');
  }, 15_000);
});

describe('calendar group sign-ups', () => {
  it('books a group sheet’s slot for the student’s group in it', async () => {
    const groupSheet = { ...sheet(), id: 10, title: 'Project check-in', participant_type: 'Group', sub_context_codes: ['group_category_5'], appointments: [sheet().appointments[0]] };
    groupsInSet = true;
    sheets = [groupSheet];
    try {
      await show();
      await until('Project check-in', 'Booked for your group, Lab team.');
      await click('Reserve');
      expect(await answer('Reserve')).toContain('for Lab team');
      await until('Project check-in');
      expect(sent('POST', '/api/v1/calendar_events/1/reservations/7')).toHaveLength(1);
    } finally {
      sheets = null;
      groupsInSet = false;
    }
  }, 15_000);
});

describe('the list of calendars in a narrow window', () => {
  it('starts closed whatever was chosen in a wide one, lies over the calendar, and changes no choice', async () => {
    localStorage.setItem('courseline.calendar.list', 'on');
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(max-width: 59.99rem)', addEventListener: () => {}, removeEventListener: () => {} }));
    const list = () => host.querySelector('aside[aria-label="Calendars"]');
    const toggle = () => act(async () => host.querySelector<HTMLElement>('button[aria-label="Calendars"]')!.click());
    await show();
    await until('Day');
    expect(list()).toBeNull();
    await toggle();
    expect(list()!.parentElement!.className).toContain('absolute');
    await act(async () => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(list()).toBeNull();
    await toggle();
    await toggle();
    expect(list()).toBeNull();
    expect(localStorage.getItem('courseline.calendar.list')).toBe('on');
  }, 15_000);
});

describe('calendar views', () => {
  const view = () => host.querySelector('[aria-label="View"] [aria-pressed="true"]')!.textContent;
  const key = (d: Date) => d.toLocaleDateString('sv');
  const columns = () => [...host.querySelectorAll('[role="group"][data-day]')];

  it('shows a week and a day by the hour, and a year of small months', async () => {
    await show();
    await until('Study group');
    expect(view()).toBe('Month');
    expect(host.querySelector('h1')!.textContent).toBe(new Date().toLocaleDateString('en', { month: 'long', year: 'numeric' }));

    await click('Week');
    expect(columns()).toHaveLength(7);
    const today = columns().find((c) => c.getAttribute('data-day') === key(new Date()))!;
    expect(today.textContent).toContain('Study group');

    await click('Day');
    expect(columns()).toHaveLength(1);
    expect(host.textContent).toContain('No event selected');
    // Beside the day there is room for the details.
    await openItem('Study group');
    expect(popover()).toBeNull();
    expect(host.querySelector('aside[aria-label="Details"]')!.textContent).toContain('Library');
    await click('Next day');
    expect(columns()[0].textContent).not.toContain('Study group');
    await click('Today');
    expect(columns()[0].textContent).toContain('Study group');

    await click('Year');
    expect(host.querySelector('h1')!.textContent).toBe(String(new Date().getFullYear()));
    await click('March');
    expect(view()).toBe('Month');
    expect(host.querySelector('h1')!.textContent).toContain('March');
  }, 15_000);

  it('goes to the next or previous week with two fingers sideways on a trackpad, one week per swipe', async () => {
    await show('/calendar?view=week&date=2026-10-07');
    await until('all-day');
    const firstDay = () => columns()[0].getAttribute('data-day');
    const start = firstDay()!;
    let t = 1000;
    // Sent at once, with the Mac's own times: the swipe ends where the fingers left, whatever the machine's speed.
    const flick = (way: 1 | -1) => {
      t += 1000;
      const box = columns()[0].closest('section')!;
      const events: [number, number][] = [
        ...[3, 8, 7, 14, 12, 24, 29, 25, 33].map((px): [number, number] => [8, px]),
        ...Array.from({ length: 30 }, (_, i): [number, number] => [i ? 16.7 : 25, Math.round(60 * 0.95 ** i)]),
      ];
      act(() => {
        for (const [dt, px] of events) {
          const e = new WheelEvent('wheel', { deltaX: way * px, bubbles: true, cancelable: true });
          Object.defineProperty(e, 'timeStamp', { value: (t += dt) });
          box.dispatchEvent(e);
        }
      });
    };
    flick(1); // fingers to the left: the next week
    expect(firstDay()).toBe(key(new Date(new Date(`${start}T12:00`).getTime() + 7 * 86_400_000)));
    await act(() => new Promise((r) => setTimeout(r, 300))); // a second swipe right after a turn turns nothing
    flick(-1);
    expect(firstDay()).toBe(start);
  }, 15_000);

  describe("the browser's back swipe over the week", () => {
    let t = 1_000_000;
    /** A small swipe on `on`: which of its events the page kept from the browser. */
    const swipe = (on: Element) => {
      t += 1000;
      return [6, 14, 30].map((deltaX) => {
        const e = new WheelEvent('wheel', { deltaX, bubbles: true, cancelable: true });
        Object.defineProperty(e, 'timeStamp', { value: (t += 8) });
        act(() => void on.dispatchEvent(e));
        return e.defaultPrevented;
      });
    };
    const kept = [true, true, true];
    const week = () => columns()[0].closest('section')!;
    /** The week follows the fingers: its own listeners are there. */
    const follows = async () => {
      const slide = columns()[0].closest<HTMLElement>('div.overflow-hidden > div')!;
      swipe(week());
      const moved = slide.style.transform;
      await act(() => new Promise((r) => setTimeout(r, 300)));
      return moved !== '';
    };
    afterEach(() => {
      workFails = false;
      coursesWait = null;
    });

    it('stays off while the courses load, and no longer than the week is shown', async () => {
      let release = () => {};
      coursesWait = new Promise((r) => (release = r));
      await show('/calendar?view=week&date=2026-10-07');
      for (let i = 0; i < 200 && document.documentElement.style.overscrollBehaviorX !== 'none'; i++) await act(() => new Promise((r) => setTimeout(r, 10)));
      expect(page()).not.toContain('all-day');
      expect(document.documentElement.style.overscrollBehaviorX).toBe('none');
      expect(swipe(host)).toEqual(kept);
      await act(async () => release());
      await until('all-day');
      expect(await follows()).toBe(true);
      await click('Month');
      expect(document.documentElement.style.overscrollBehaviorX).toBe('');
      expect(swipe(host)).toEqual([false, false, false]);
    }, 15_000);

    it('stays off through an error, and the week can be swiped after a retry', async () => {
      workFails = true;
      await show('/calendar?view=week&date=2026-10-07');
      await until('Try again');
      expect(swipe(host)).toEqual(kept);
      workFails = false;
      await click('Try again');
      await until('all-day');
      expect(swipe(week())).toEqual(kept);
      await act(() => new Promise((r) => setTimeout(r, 300)));
      expect(await follows()).toBe(true);
    }, 15_000);

    it('is off, and the week can be swiped, on coming back after an error', async () => {
      workFails = true;
      await show('/calendar?view=week&date=2026-10-07');
      await until('Try again');
      const link = (href: string) => act(async () => host.querySelector<HTMLAnchorElement>(`a[href="${href}"]`)!.click());
      await link('/');
      expect(document.documentElement.style.overscrollBehaviorX).toBe('');
      workFails = false;
      await link('/calendar');
      await click('Week');
      await until('all-day');
      expect(swipe(week())).toEqual(kept);
      await act(() => new Promise((r) => setTimeout(r, 300)));
      expect(await follows()).toBe(true);
    }, 15_000);
  });

  it('opens on the view and day in the address', async () => {
    await show('/calendar?view=day&date=2026-10-06');
    await until('No event selected');
    expect(columns()[0].getAttribute('data-day')).toBe('2026-10-06');
  }, 15_000);

  it('closes the details on Escape and gives the focus back', async () => {
    await show();
    await until('Study group');
    const item = [...host.querySelectorAll<HTMLButtonElement>('[data-item]')].find((b) => b.textContent?.startsWith('Study group'))!;
    item.focus();
    await openItem('Study group');
    expect(popover()!.contains(document.activeElement)).toBe(true);
    await act(async () => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(popover()).toBeNull();
    expect(document.activeElement).toBe(item);
  }, 15_000);

  it('keeps a form with something typed in it: a press outside does nothing, and Escape asks', async () => {
    await show();
    await until('Study group');
    const pressOutside = () =>
      act(async () => {
        host.dispatchEvent(new Event('pointerdown', { bubbles: true }));
        [...host.querySelectorAll<HTMLButtonElement>('[data-item]')].find((b) => b.textContent?.startsWith('Study group'))!.click();
      });
    const escape = () => act(async () => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));

    await click('New event');
    await type('Event title', 'Dentist');
    await pressOutside();
    await escape();
    await answer('Keep working');
    expect(popover()!.querySelector<HTMLInputElement>('input[aria-label="Event title"]')!.value).toBe('Dentist');
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    await escape();
    await answer('Discard');
    expect(popover()).toBeNull();

    // An empty form closes at once.
    await click('New event');
    await act(async () => void host.dispatchEvent(new Event('pointerdown', { bubbles: true })));
    expect(popover()).toBeNull();
    expect(question()).toBeNull();
  }, 15_000);

  it('asks before leaving an event being edited in the day’s side panel', async () => {
    await show('/calendar?view=day');
    await until('Study group');
    await openItem('Study group');
    await click('Edit');
    await click('Next day'); // nothing typed yet, but nothing to lose either
    await click('Today');
    await openItem('Study group');
    await click('Edit');
    await type('Event title', 'Study group (moved)');
    await openItem('Team meeting');
    await answer('Keep working');
    await click('Next day');
    await answer('Keep working');
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Event title"]')!.value).toBe('Study group (moved)');
  }, 15_000);

  it('hides a calendar unticked in the list, and remembers it', async () => {
    await show();
    await until('Study group', 'My events');
    const tick = [...host.querySelectorAll('label')].find((l) => l.textContent === 'My events')!.querySelector('input')!;
    expect(tick.checked).toBe(true);
    await act(async () => tick.click());
    expect(host.textContent).not.toContain('Study group');
    expect(host.textContent).toContain('Team meeting');
    expect(localStorage.getItem('courseline.calendar.hidden')).toBe('["user_42"]');
  }, 15_000);
});

describe('calendar groups and undated', () => {
  it('shows the student’s group events, named by the group, and the undated ones under Undated', async () => {
    await show();
    await until('Team meeting', 'Undated');
    await openItem('Team meeting');
    expect(popover()!.textContent).toContain('Lab team');
    expect(calls.some((c) => path(c) === '/api/v1/calendar_events' && c.url.searchParams.getAll('context_codes[]').includes('group_7'))).toBe(true);
    const undated = [...host.querySelectorAll('details')].find((d) => d.textContent?.startsWith('Undated'))!;
    // The count needs the undated assignments too, which are asked for once it is opened.
    await act(async () => {
      undated.open = true;
      undated.dispatchEvent(new Event('toggle'));
    });
    await until('Undated · 1');
    expect(undated.textContent).toContain('Pick a project topic');
    expect(undated.textContent).toContain('No date');
  }, 15_000);
});

describe('calendar feed', () => {
  it('copies the .ics address and says what it is for', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await show();
    await until('Calendar feed');
    await click('Calendar feed');
    await until('Feed address copied.', 'subscribe');
    expect(writeText).toHaveBeenCalledWith('https://school.test/feeds/calendars/user_abc.ics');
    delete (navigator as { clipboard?: unknown }).clipboard;
  }, 15_000);
});
