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

// calendar-dashboard (finish): the calendar's sign-up slots (reserve, cancel a booking), personal events (add, edit,
// delete) and the calendar feed button, against a fake Canvas.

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
const personal: { id: number; title: string; start_at: string; end_at: string; context_code: string; location_name: string; series_uuid?: string } = {
  id: 300,
  title: 'Study group',
  start_at: at(0, 12),
  end_at: at(0, 13),
  context_code: 'user_42',
  location_name: 'Library',
};

const path = (c: Call) => c.url.pathname.replace(/^\/canvas-proxy/, '');
/** Sheets to answer with instead of the usual one; the student's group in set 5. */
let sheets: object[] | null = null;
let groupsInSet = false;
const method = (c: Call) => c.init?.method ?? 'GET';
const body = (c: Call) => JSON.parse(String(c.init?.body ?? '{}'));

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
let calls: Call[];

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('courseline.credentials', JSON.stringify({ baseUrl: 'https://school.test', token: 'T' }));
  localStorage.setItem('courseline.welcome', 'done'); // past the first run
  localStorage.setItem('theme', 'light');
  ({ calls } = installFetch((c) => {
    const p = path(c);
    if (p === '/api/v1/users/self/profile') return json({ id: 42, name: 'Sam Student', short_name: 'Sam', calendar: { ics: 'https://school.test/feeds/calendars/user_abc.ics' } });
    if (p === '/api/v1/courses') return json([{ id: 1, name: 'Biology', enrollments: [] }]);
    if (p === '/api/v1/courses/1/assignments') return json([]);
    if (p === '/api/v1/appointment_groups') return json(sheets ?? [sheet()]);
    if (p === '/api/v1/users/self/groups') return json([{ id: 7, name: 'Lab team', course_id: 1, context_type: 'Course', ...(groupsInSet ? { group_category_id: 5 } : {}) }]);
    if (p === '/api/v1/calendar_events' && method(c) === 'GET' && c.url.searchParams.get('undated') === 'true')
      return json(c.url.searchParams.getAll('context_codes[]').includes('group_7') ? [{ id: 400, title: 'Pick a project topic', start_at: null, end_at: null, context_code: 'group_7' }] : []);
    if (p === '/api/v1/calendar_events' && method(c) === 'GET')
      return json([
        ...(c.url.searchParams.getAll('context_codes[]').includes('user_42') ? [personal] : []),
        ...(c.url.searchParams.getAll('context_codes[]').includes('group_7') ? [{ id: 401, title: 'Team meeting', start_at: at(0, 15), end_at: at(0, 16), context_code: 'group_7' }] : []),
      ]);
    if (p === '/api/v1/calendar_events' && method(c) === 'POST') return json({ id: 301, ...body(c).calendar_event });
    if (p.startsWith('/api/v1/calendar_events/')) return json({ id: 1 });
    if (p === '/api/v1/planner_notes') return json([]);
    return undefined;
  }));
  vi.stubGlobal('confirm', vi.fn(() => true));
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const show = () =>
  act(async () =>
    root.render(
      <ThemeProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={['/calendar']}>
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

async function until(...texts: string[]) {
  for (let i = 0; i < 400; i++) {
    if (texts.every((x) => host.textContent?.includes(x))) return;
    await act(() => new Promise((r) => setTimeout(r, 10)));
  }
  throw new Error(`Never showed ${JSON.stringify(texts)}. The page says: ${host.textContent}`);
}
const click = (text: string) => act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent === text)!.click());
const type = (label: string, value: string) =>
  act(async () => {
    const input = host.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
const sent = (m: string, p: string) => calls.filter((c) => method(c) === m && path(c) === p);

describe('calendar sign-up slots', () => {
  it('lists open slots, reserves one after a confirm, and cancels the student’s booking from the day list', async () => {
    await show();
    await until('Sign-up slots', 'Office hours', 'Reserve', '2 left', 'Your booking');
    await click('Reserve');
    expect(window.confirm).toHaveBeenCalled();
    await until('Sign-up slots');
    expect(sent('POST', '/api/v1/calendar_events/1/reservations')).toHaveLength(1);

    await click('Cancel booking');
    await until('Office hours');
    // The booking (child event 20) is what is deleted, not the slot.
    expect(sent('DELETE', '/api/v1/calendar_events/20')).toHaveLength(1);
  }, 15_000);

  it('does not reserve when the confirm is declined', async () => {
    vi.stubGlobal('confirm', vi.fn(() => false));
    await show();
    await until('Reserve');
    await click('Reserve');
    expect(calls.some((c) => path(c).endsWith('/reservations'))).toBe(false);
  }, 15_000);
});

describe('calendar personal events', () => {
  it('adds, edits and deletes the student’s own events', async () => {
    await show();
    await until('Study group', 'Library', 'Add an event');

    await click('Add an event');
    await type('Event title', 'Dentist');
    await type('Location (optional)', 'Clinic');
    await click('Add event');
    await until('Add an event');
    const [created] = sent('POST', '/api/v1/calendar_events');
    expect(body(created).calendar_event).toMatchObject({ context_code: 'user_42', title: 'Dentist', location_name: 'Clinic', all_day: false });

    await click('Edit');
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Event title"]')!.value).toBe('Study group');
    await type('Event title', 'Study group (moved)');
    await click('Save');
    await until('Add an event');
    expect(body(sent('PUT', '/api/v1/calendar_events/300')[0]).calendar_event.title).toBe('Study group (moved)');

    await click('Delete');
    await until('Study group');
    expect(sent('DELETE', '/api/v1/calendar_events/300')).toHaveLength(1);
  }, 15_000);
});

describe('calendar repeating and all-day events', () => {
  it('adds a weekly series and an all-day event, and asks which of a series to delete', async () => {
    personal.series_uuid = 'series-1';
    try {
      await show();
      await until('Study group', 'Repeats', 'Add an event');

      await click('Add an event');
      await type('Event title', 'Reading group');
      await act(async () => {
        const select = host.querySelector<HTMLSelectElement>('select[aria-label="Repeats"]')!;
        select.value = 'weekly';
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await click('Add event');
      await until('Add an event');
      expect(body(sent('POST', '/api/v1/calendar_events')[0]).calendar_event).toMatchObject({ title: 'Reading group', rrule: 'FREQ=WEEKLY;INTERVAL=1;COUNT=8' });

      await click('Add an event');
      await type('Event title', 'Field trip');
      await act(async () => [...host.querySelectorAll('label')].find((l) => l.textContent === 'All day')!.querySelector('input')!.click());
      expect(host.querySelector('input[aria-label="Starts"]')).toBeNull();
      await click('Add event');
      await until('Add an event');
      expect(body(sent('POST', '/api/v1/calendar_events')[1]).calendar_event).toMatchObject({ title: 'Field trip', all_day: true });

      await click('Delete');
      await until('This and the following');
      expect(window.confirm).not.toHaveBeenCalled();
      await click('All in the series');
      await until('Study group');
      const [deleted] = sent('DELETE', '/api/v1/calendar_events/300');
      expect(deleted.url.searchParams.get('which')).toBe('all');
    } finally {
      delete personal.series_uuid;
    }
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
      expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('for Lab team'));
      await until('Project check-in');
      expect(sent('POST', '/api/v1/calendar_events/1/reservations/7')).toHaveLength(1);
    } finally {
      sheets = null;
      groupsInSet = false;
    }
  }, 15_000);
});

describe('calendar views', () => {
  it('shows the week in columns and the next two weeks as a list, kept in the address', async () => {
    await show();
    await until('Study group', 'Week');
    await click('Week');
    expect(host.querySelector('button[aria-pressed="true"]')!.textContent).toBe('Week');
    const week = [...host.querySelectorAll('button[aria-pressed]')].filter((b) => b.getAttribute('aria-label')?.match(/\d/));
    expect(week).toHaveLength(7);
    expect(week.some((b) => b.textContent?.includes('Study group'))).toBe(true);

    await click('Agenda');
    await until('Today ·');
    const today = host.querySelector('section[aria-label]')!;
    expect(today.textContent).toContain('Study group');
    // The sign-up booking today shows too, as one of the day's events.
    await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="Later"]')!.click());
    await until('Nothing in these two weeks.');
    await click('Today');
    await until('Study group');
    await click('Month');
    expect(host.querySelector('button[aria-pressed="true"]')!.textContent).toBe('Month');
  }, 15_000);
});

describe('calendar groups and undated', () => {
  it('shows the student’s group events, named by the group, and the undated ones under Undated', async () => {
    await show();
    await until('Team meeting', 'Lab team', 'Undated');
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
