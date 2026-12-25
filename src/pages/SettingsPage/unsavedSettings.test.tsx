// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCanvasApi } from '../../api/canvas';
import { CanvasApiError } from '../../api/client';
import { TokenForm } from '../../components/TokenForm';
import { DataProvider } from '../../context/DataContext';
import { TrailProvider } from '../../context/TrailContext';
import { forgetUnsent, unsentOf } from '../../lib/unsent';
import { installFetch, json, type Call } from '../../test/fakeFetch';
import { answer, question } from '../../test/question';
import { ContactsCard } from './ContactsCard';
import { NicknameField } from './CoursesTab';
import { InboxCard } from './InboxCard';
import { ProfileField } from './SettingsAccount';

// The forms in Settings left with something typed and opened again (useUnsaved). The calendar's: context/unsavedForms.test.tsx.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const api = createCanvasApi({ baseUrl: 'https://school.test', token: '1234~abcdefgh' } as Parameters<typeof createCanvasApi>[0]);
const onForm = vi.fn();
vi.mock('../../context/AuthContext', () => ({ useApi: () => api, useAuth: () => ({ baseUrl: 'https://school.test', source: 'token', login: vi.fn(), onForm }) }));

const WHO = 'school.test~42';
const body = (c: Call) => JSON.parse(String(c.init?.body ?? '{}'));
const BACK = 'What you typed before is back. Discard';
let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
let calls: Call[];
let fails: boolean;
let signature: string;
/** Holds back what is saved, until it is called. */
let end: (() => void) | null;
let wait: boolean;
const save = vi.fn<(value: string) => Promise<void>>();

beforeEach(async () => {
  fails = wait = false;
  forgetUnsent(WHO);
  signature = 'Sam';
  save.mockReset().mockResolvedValue();
  ({ calls } = installFetch((c) => {
    const p = c.url.pathname.replace(/^.*(?=\/api\/)/, '');
    const write = c.init?.method === 'POST' && !(p === '/api/graphql' && !body(c).query.startsWith('mutation'));
    const broken = () => json({ errors: [{ message: 'Broken' }] }, { status: 400 });
    const saved = () => (p === '/api/graphql' ? json({ data: { updateMyInboxSettings: { myInboxSettings: body(c).variables.input, errors: null } } }) : json({ id: 3 }));
    if (write && wait) return new Promise<Response>((yes) => (end = () => yes(fails ? broken() : saved())));
    if (write) return fails ? broken() : saved();
    if (p === '/api/v1/users/self/communication_channels') return json([]);
    if (p === '/api/graphql') return json({ data: { myInboxSettings: { useSignature: true, signature, useOutOfOffice: false } } });
    return undefined;
  }));
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const settle = () => act(() => new Promise((r) => setTimeout(r, 20)));
/** The page with `card`; null is another page. What was read from Canvas is read again, what was typed is not lost. */
const show = async (card: ReactNode) => {
  await act(async () =>
    root.render(
      <MemoryRouter>
        <TrailProvider owner={WHO}>{card && <DataProvider>{card}</DataProvider>}</TrailProvider>
      </MemoryRouter>,
    ),
  );
  await settle();
};
const box = () => host.querySelector<HTMLInputElement | HTMLTextAreaElement>('form input:not([type=checkbox]), form textarea');
const type = (value: string, el = box()!) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
const press = async (label: string) => {
  await act(async () => [...host.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === label || b.textContent === label)!.click());
  await settle();
};
const note = () => host.querySelector('p[role=status]')?.textContent ?? null;

const field = (name: string, value = 'Sam') => <ProfileField key={name} name={name} label={name} value={value} editable onSave={(v) => (fails && !wait ? Promise.reject(new Error('Broken')) : wait ? new Promise<void>((yes, no) => (end = () => (fails ? no(new Error('Broken')) : yes()))) : save(v))} />;
const forms = {
  'a profile field': { card: () => field('bio'), open: 'Edit', saveLabel: 'Save', empty: 'Sam', closes: true },
  'a new email': { card: () => <ContactsCard />, open: 'Add an email', saveLabel: 'Add', empty: '', closes: true },
  'the signature': { card: () => <InboxCard />, open: null, saveLabel: 'Save', empty: 'Sam', closes: false },
};
const TEXT = 'sam@home.test';

describe.each(Object.entries(forms))('%s', (_, form) => {
  const open = () => (form.open && !box() ? press(form.open) : Promise.resolve());
  const leaveTyped = async () => {
    await show(form.card());
    await open();
    expect([box()!.value, note()]).toEqual([form.empty, null]);
    await type(TEXT);
    await show(null);
    expect(question()).toBeNull();
    await show(form.card());
  };

  it('left with something typed is there again, open, until it is saved', async () => {
    await leaveTyped();
    expect([box()?.value, note()]).toEqual([TEXT, BACK]);
    await press(form.saveLabel);
    if (form.closes) expect(box()).toBeNull();
    else expect([note(), host.textContent!.includes('Saved in Canvas.')]).toEqual([null, true]);
    signature = TEXT;
    await show(null);
    await show(form.card());
    if (form.closes) expect(box()).toBeNull();
    await open();
    expect(note()).toBeNull();
  });

  it('is gone once it is discarded', async () => {
    await leaveTyped();
    await press('Discard');
    await answer('Discard');
    expect([box()!.value, note()]).toEqual([form.empty, null]);
    await show(null);
    await show(form.card());
    if (form.closes) expect(box()).toBeNull();
    else expect([box()!.value, note()]).toEqual([form.empty, null]);
  });

  it('left while it is being saved is there again only if that fails', async () => {
    for (const no of [false, true]) {
      await show(form.card());
      await open();
      await type(TEXT);
      wait = true;
      await press(form.saveLabel);
      await show(null);
      await show(form.card());
      expect([box()?.value ?? form.empty, note()]).toEqual([form.empty, null]);
      fails = no;
      await act(async () => end!());
      wait = false;
      await settle();
      await show(null);
      await show(form.card());
      if (no) expect([box()!.value, note()]).toEqual([TEXT, 'What you typed before is back. It could not be sent to Canvas. Discard']);
      else expect(note()).toBeNull();
      await show(null);
      forgetUnsent(WHO);
    }
  });

  it('a save that fails keeps the text, on the page and after it', async () => {
    fails = true;
    await show(form.card());
    await open();
    await type(TEXT);
    await press(form.saveLabel);
    expect([box()!.value, host.textContent!.includes('Broken')]).toEqual([TEXT, true]);
    await show(null);
    await show(form.card());
    expect([box()!.value, note()]).toEqual([TEXT, 'What you typed before is back. It could not be sent to Canvas. Discard']);
  });
});

it.each(['a profile field', 'a new email'] as const)('Cancel drops %s that came back', async (name) => {
  const form = forms[name];
  await show(form.card());
  await press(form.open);
  await type(TEXT);
  await show(null);
  await show(form.card());
  await press('Cancel');
  expect(await answer('Discard')).toBe('Discard what you typed?');
  expect(box()).toBeNull();
  await show(null);
  await show(form.card());
  expect(box()).toBeNull();
});

it('a profile field comes back in that one only, and not once the school refuses it', async () => {
  await show(field('bio'));
  await press('Edit');
  await type('Mine');
  await show(field('name'));
  expect(box()).toBeNull();
  await show(field('bio', 'Changed'));
  expect([box()!.value, note()!.includes('this was changed in Canvas since then')]).toEqual(['Mine', true]);
  save.mockRejectedValue(new CanvasApiError('no', 403, 'forbidden'));
  await press('Save');
  expect(box()).toBeNull();
  await show(null);
  await show(field('bio'));
  expect(box()).toBeNull();
});

it('a phone comes back as a phone', async () => {
  await show(<ContactsCard />);
  await press('Add a phone');
  await type('+34 600');
  await show(null);
  await show(<ContactsCard />);
  expect([(box() as HTMLInputElement).type, box()!.value]).toEqual(['tel', '+34 600']);
});

it('the signature shows a change made in Canvas since', async () => {
  await show(<InboxCard />);
  await type('Mine');
  await show(null);
  signature = 'Sam B.';
  await show(<InboxCard />);
  expect([box()!.value, note()!.includes('this was changed in Canvas since then')]).toEqual(['Mine', true]);
  expect(calls.some((c) => body(c).query?.startsWith('mutation'))).toBe(false);
});

it('a nickname is saved when its field goes with the page, unless Escape put the old one back', async () => {
  const onSave = vi.fn();
  const nickname = <NicknameField nickname="Bio" canvasName="Biology" max={80} onSave={onSave} />;
  await show(nickname);
  const input = () => host.querySelector('input')!;
  await type('Cells', input());
  expect(onSave).not.toHaveBeenCalled();
  await show(null);
  expect(onSave.mock.calls).toEqual([['Cells']]);
  await show(nickname);
  await type('Other', input());
  await act(async () => void input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  await show(null);
  expect(onSave).toHaveBeenCalledOnce();
});

it('a nickname half typed is dropped when the sign-in ends', async () => {
  const onSave = vi.fn();
  await show(<NicknameField nickname="Bio" canvasName="Biology" max={80} onSave={onSave} />);
  await type('Cel', host.querySelector('input')!);
  await act(async () => root.render(null)); // the student's whole app goes
  expect(onSave).not.toHaveBeenCalled();
});

it('never keeps the access token or the Canvas address', async () => {
  await show(<TokenForm />);
  for (const input of host.querySelectorAll<HTMLInputElement>('input:not([type=checkbox]):not([type=file])')) await type('1234~secret', input);
  expect([...host.querySelectorAll('input')].some((i) => i.value === '1234~secret')).toBe(true);
  expect(unsentOf(WHO).any()).toBe(false);
  await show(null);
  expect(unsentOf(WHO).any()).toBe(false);
  await show(<TokenForm />);
  expect([...host.querySelectorAll('input')].some((i) => i.value === '1234~secret')).toBe(false);
});
