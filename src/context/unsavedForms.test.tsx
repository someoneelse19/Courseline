// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useNavigate, useParams, type NavigateFunction } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CalendarEvent, PlannerNote } from '../api/types';
import { Popover } from '../components/Calendar';
import { NewItem } from '../components/Calendar/NewItem';
import { PersonalEventForm } from '../components/CalendarTools';
import { EventSheet } from '../components/PhoneCalendar/EventSheet';
import { AddNoteForm, EditNoteForm } from '../components/TodoCard';
import { answer, question } from '../test/question';
import { TrailProvider } from './TrailContext';

// The calendar's event and note forms, on a computer (in a popover) and a phone (in a sheet), left with something typed
// and opened again (useUnsaved). The editors and reply boxes: unsaved.test.tsx.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const api = { createPersonalEvent: vi.fn(), updatePersonalEvent: vi.fn(), createPlannerNote: vi.fn(), updatePlannerNote: vi.fn() };
vi.mock('../hooks/useCalendarRange', () => ({ useCalendarRefresh: () => done }));
vi.mock('./AuthContext', () => ({ useApi: () => api, useAuth: () => ({ source: 'token', baseUrl: 'https://school.test', user: { id: '42' } }) }));

let inCanvas = 'Dentist';
const event = (id: number) => ({ id, title: inCanvas, start_at: '2026-10-07T09:00:00', end_at: '2026-10-07T10:00:00', context_code: 'user_42', location_name: '' }) as CalendarEvent;
const note = (id: number) => ({ id, title: inCanvas, todo_date: '2026-10-07T12:00:00', course_id: null }) as unknown as PlannerNote;
const done = vi.fn();
const at = { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 } as DOMRect;
/** /<where>/<what>/<id or day> */
function Screen() {
  const { where, what, id = '' } = useParams();
  const n = Number(id);
  if (where === 'phone')
    return <EventSheet key={what + id} userId={42} courses={[]} notes day={what === 'new' ? id : '2026-10-07'} event={what === 'event' ? event(n) : undefined} note={what === 'note' ? note(n) : undefined} onSaved={done} onClose={() => navigate('/')} />;
  const leave = () => navigate('/');
  return (
    <Popover key={what + id} at={at} label="Form" onClose={leave}>
      {what === 'item' && <NewItem userId={42} courses={[]} notes day={id} onClose={leave} />}
      {what === 'new' && <PersonalEventForm userId={42} day={id} onDone={done} onCancel={leave} />}
      {what === 'event' && <PersonalEventForm userId={42} day="" event={event(n)} onDone={done} onCancel={leave} />}
      {what === 'newnote' && <AddNoteForm courses={[]} day={id} onAdded={done} onCancel={leave} />}
      {what === 'note' && <EditNoteForm courses={[]} note={{ id: n, title: inCanvas, day: '2026-10-07', courseId: null }} onSaved={done} onCancel={leave} />}
    </Popover>
  );
}

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
let navigate: NavigateFunction;
const Nav = () => ((navigate = useNavigate()), null);
const start = () =>
  act(async () =>
    root.render(
      <MemoryRouter>
        <TrailProvider>
          <Nav />
          <Routes>
            <Route path="/" element={null} />
            <Route path="/:where/:what/:id" element={<Screen />} />
          </Routes>
        </TrailProvider>
      </MemoryRouter>,
    ),
  );
beforeEach(async () => {
  inCanvas = 'Dentist';
  done.mockReset();
  for (const f of Object.values(api)) f.mockReset().mockResolvedValue({ id: 9 });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await start();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const go = (to: string) => act(async () => void navigate(to));
const field = (label: string) => document.querySelector<HTMLInputElement>(`[role=dialog] input[aria-label="${label}"]`)!;
const title = () => field('Event title') ?? field('Note');
const note$ = () => document.querySelector('p[role=status]')?.textContent ?? null;
const type = (el: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
const press = (label: string) => act(async () => [...document.querySelectorAll<HTMLElement>('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === label)!.click());
const escape = () => act(async () => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
const BACK = 'What you typed before is back. Discard';

const forms = {
  'a new event on a computer': { at: '/wide/new/2026-10-14', other: '/wide/new/2026-10-15', call: 'createPersonalEvent', save: 'Add event', empty: '' },
  'an event on a computer': { at: '/wide/event/5', other: '/wide/event/6', call: 'updatePersonalEvent', save: 'Save', empty: 'Dentist' },
  'a new note on a computer': { at: '/wide/newnote/2026-10-14', other: '/wide/newnote/2026-10-15', call: 'createPlannerNote', save: 'Add note', empty: '' },
  'a note on a computer': { at: '/wide/note/5', other: '/wide/event/5', call: 'updatePlannerNote', save: 'Save', empty: 'Dentist' },
  'a new event on a phone': { at: '/phone/new/2026-10-14', other: '/phone/new/2026-10-15', call: 'createPersonalEvent', save: 'Add event', empty: '' },
  'an event on a phone': { at: '/phone/event/5', other: '/phone/note/5', call: 'updatePersonalEvent', save: 'Save', empty: 'Dentist' },
  'a note on a phone': { at: '/phone/note/5', other: '/phone/note/6', call: 'updatePlannerNote', save: 'Save', empty: 'Dentist' },
} as const;

describe.each(Object.entries(forms))('%s', (_, form) => {
  it('left with something typed is there again, in that one only', async () => {
    await go(form.at);
    expect([title().value, note$()]).toEqual([form.empty, null]);
    await type(title(), 'Mine');
    await go('/');
    expect(question()).toBeNull();
    await go(form.other);
    expect([title().value, note$()]).toEqual([form.empty, null]);
    await go(form.at);
    expect([title().value, note$()]).toEqual(['Mine', BACK]);
    await press(form.save);
    expect(api[form.call]).toHaveBeenCalledOnce();
    expect(done).toHaveBeenCalledOnce();
    await go('/');
    await go(form.at);
    expect([title().value, note$()]).toEqual([form.empty, null]);
  });

  it('is gone once it is discarded, from the note or in closing', async () => {
    await go(form.at);
    await type(title(), 'Mine');
    await escape();
    await answer('Keep working');
    await escape();
    await answer('Discard');
    await go(form.at);
    expect([title().value, note$()]).toEqual([form.empty, null]);
    await type(title(), 'Mine');
    await go('/');
    await go(form.at);
    await press('Discard');
    await answer('Discard');
    expect([title().value, note$()]).toEqual([form.empty, null]);
    await go('/');
    await go(form.at);
    expect(note$()).toBeNull();
  });

  it('Discard takes the error of a save that failed with it', async () => {
    api[form.call].mockRejectedValue(new Error('Canvas said no'));
    await go(form.at);
    await type(title(), 'Mine');
    await go('/');
    await go(form.at);
    await press(form.save);
    expect(document.body.textContent).toContain('Canvas said no');
    await press('Discard');
    await answer('Discard');
    expect(title().value).toBe(form.empty);
    expect(document.body.textContent).not.toContain('Canvas said no');
  });

  it('left while it is being saved is there again only if that fails', async () => {
    for (const fails of [false, true]) {
      let end = () => {};
      api[form.call].mockImplementation(() => new Promise<{ id: number }>((yes, no) => (end = () => (fails ? no(new Error('No')) : yes({ id: 1 })))));
      await go(form.at);
      await type(title(), 'Mine');
      await press(form.save);
      await go('/');
      await go(form.at);
      expect([title().value, note$()]).toEqual([form.empty, null]);
      await act(async () => end());
      await go('/');
      await go(form.at);
      expect([title().value, note$()]).toEqual(fails ? ['Mine', 'What you typed before is back. It could not be sent to Canvas. Discard'] : [form.empty, null]);
    }
  });
});

it.each(['/wide/new/2026-10-14', '/wide/newnote/2026-10-14', '/phone/new/2026-10-14'])('says which day it is on when that is another than the one it is opened for (%s)', async (path) => {
  await go(path);
  await type(title(), 'Mine');
  await type(document.querySelector<HTMLInputElement>('input[type=date]')!, '2026-10-20');
  await go('/');
  await go(path);
  expect(note$()).toBe('What you typed before is back. It is on Tuesday, October 20. Discard');
  await go('/');
  await go(path.replace('14', '20'));
  expect([title().value, note$()]).toEqual(['', null]);
});

it.each(['/wide/event/5', '/wide/note/5', '/phone/event/5', '/phone/note/5'])('says when it was changed in Canvas meanwhile (%s)', async (path) => {
  await go(path);
  await type(title(), 'Mine');
  await go('/');
  inCanvas = 'Dentist, moved';
  await go(path);
  expect(title().value).toBe('Mine');
  expect(note$()).toContain('this was changed in Canvas since then');
});

it('the phone’s sheet comes back on the tab it was on, and the tab alone is nothing typed', async () => {
  await go('/phone/new/2026-10-14');
  expect(document.querySelector('[role=dialog]')!.getAttribute('aria-label')).toBe('New event or note'); // its title is the two tabs
  await press('Note');
  await go('/');
  await go('/phone/new/2026-10-14');
  expect([!!field('Event title'), note$()]).toEqual([true, null]);
  await press('Note');
  await type(field('Note'), 'Buy gloves');
  await go('/');
  await go('/phone/new/2026-10-14');
  expect([field('Note').value, note$()]).toEqual(['Buy gloves', BACK]);
});

it.each(['new/2026-10-14', 'event/5', 'newnote/2026-10-14', 'note/5'])('Cancel asks once before it drops what is typed (%s), and not when nothing is', async (form) => {
  await go(`/wide/${form}`);
  const first = () => document.querySelector<HTMLInputElement>('form input');
  const before = first()!.value;
  await type(first()!, 'Mine');
  await press('Cancel');
  expect(await answer('Keep working')).toBe('Discard what you typed?');
  expect(first()!.value).toBe('Mine');
  await press('Cancel');
  await answer('Discard');
  expect([question(), first()]).toEqual([null, null]);
  await go(`/wide/${form}`);
  expect([first()!.value, note$()]).toEqual([before, null]);
  await press('Cancel');
  expect([question(), first()]).toEqual([null, null]);
});

it('Cancel drops it, and signing out too', async () => {
  await go('/wide/new/2026-10-14');
  await type(title(), 'Mine');
  await press('Cancel');
  await answer('Discard');
  await go('/wide/new/2026-10-14');
  expect(title().value).toBe('');
  await type(title(), 'Mine');
  await act(async () => root.render(null)); // the providers go with the session
  await start();
  await go('/wide/new/2026-10-14');
  expect([title().value, note$()]).toEqual(['', null]);
});

describe('closing a form with text that came back', () => {
  it.each(['/wide/new/2026-10-14', '/wide/newnote/2026-10-14', '/phone/new/2026-10-14', '/phone/note/5'])('asks, and Discard empties it for the next time (%s)', async (path) => {
    await go(path);
    const before = title().value;
    await type(title(), 'Mine');
    await go('/');
    await go(path);
    await escape(); // nothing typed since it came back
    await answer('Keep working');
    expect(title().value).toBe('Mine');
    await escape();
    await answer('Discard');
    expect(title()).toBeNull();
    await go(path);
    expect([title().value, note$()]).toEqual([before, null]);
  });
});

describe('New event with its Event and Note tabs on a computer', () => {
  const at = '/wide/item/2026-10-14';
  const tab = (name: string) => act(async () => [...document.querySelectorAll<HTMLElement>('[role=dialog] button[aria-pressed]')].find((b) => b.textContent === name)!.click());

  it('keeps the title, the day and the place when going between Event and Note', async () => {
    await go(at);
    await type(field('Event title'), 'Mine');
    await type(field('Location (optional)'), 'Library');
    await type(field('Day'), '2026-10-20');
    await tab('Note');
    expect([field('Note').value, field('Day').value]).toEqual(['Mine', '2026-10-20']);
    await type(field('Note'), 'Mine, longer');
    await tab('Event');
    expect([field('Event title').value, field('Location (optional)').value, field('Day').value]).toEqual(['Mine, longer', 'Library', '2026-10-20']);
  });

  it.each([at, '/phone/new/2026-10-14'])('stays on its tab while it is being saved, and shows why that failed (%s)', async (path) => {
    let fail = () => {};
    api.createPersonalEvent.mockImplementation(() => new Promise((_, no) => (fail = () => no(new Error('Canvas said no')))));
    await go(path);
    await type(title(), 'Mine');
    await press('Add event');
    await tab('Note');
    expect(!!field('Event title')).toBe(true);
    await act(async () => fail());
    expect(document.body.textContent).toContain('Canvas said no');
    await tab('Note');
    expect(field('Note').value).toBe('Mine');
  });

  it.each(['Cancel', 'Escape'])('asks about what is typed under the other tab, and starts empty next time (%s)', async (how) => {
    const close = () => (how === 'Escape' ? escape() : press('Cancel'));
    await go(at);
    await type(field('Location (optional)'), 'Library');
    await tab('Note'); // nothing of it shows here
    await close();
    expect(await answer('Keep working')).toBe('Discard what you typed?');
    await close();
    await answer('Discard');
    expect([question(), title()]).toEqual([null, null]);
    await go(at);
    expect([field('Event title').value, field('Location (optional)').value, note$()]).toEqual(['', '', null]);
  });

  it('left with the page, it is there again on the tab it was on, also when the window has become a phone', async () => {
    await go(at);
    await tab('Note');
    await type(field('Note'), 'Buy gloves');
    for (const path of [at, '/phone/new/2026-10-14', at]) {
      await go('/');
      await go(path);
      expect([field('Note')?.value, note$()]).toEqual(['Buy gloves', BACK]);
    }
  });
});
