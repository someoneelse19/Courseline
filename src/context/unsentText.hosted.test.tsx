import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, vi } from 'vitest';
import App from '../App';
import { fakeCanvasAnswer, lab, routes, syllabus } from '../test/fakeCanvas';
import { json } from '../test/fakeFetch';
import { act, bodyEnded, it } from '../test/oneAtATime';
import { choose, dropdown } from '../test/select';
import { installHosted, PROXY, SCHOOL, testKey, type Hosted } from '../test/hostedProxy';
import { forgetCookieKey, setKeyStore } from '../lib/tokenVault';
import { forgetUnsent } from '../lib/unsent';
import { forgetAttempts } from '../pages/QuizTakePage/useAnswerSaver';
import { AuthProvider } from './AuthContext';
import { beginSession, finishEndings, markEnded, savedSession, STORAGE_KEY } from './hostedSignIn';
import { LanguageProvider } from './LanguageContext';
import { PullProvider } from './PullContext';
import { ThemeProvider } from './ThemeContext';

// What is typed and not sent when the sign-in changes in another tab, in the whole app with the real proxy. The other
// tab is only what it leaves behind: the saved sign-in and the cookies.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// The whole app several times over in one test: on a busy computer more than the usual 5 s.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });
vi.mock('../components/RichTextEditor', () => ({
  RichTextEditor: ({ value, onChange }: { value: string; onChange: (html: string) => void }) => <textarea data-testid="editor" defaultValue={value} onChange={(e) => onChange(`<p>${e.target.value}</p>`)} />,
}));

const SAM = '1234~SAMSECRETSECRET';
const ANA = '1234~ANASECRETSECRET';
const TEXT = 'Written by Sam';

let h: Hosted;
let el: HTMLElement;
let unmount: () => void;
let revoked: boolean;
const essayTypes: string[] = [];
let refuse: number | null; // Canvas's own answer to a write

const pause = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
let asking = new Set<{ path: string }>(); // requests on their way; each test its own, as one may still have some when the next begins
/** Until nothing is loading or on its way any more, seen twice in a row: how long that takes depends on the computer. Fails, with what it waits for, if that never comes. */
const settle = async () => {
  await pause(40);
  const loading = () => [...[...asking].map((r) => r.path), ...[...el.querySelectorAll('.animate-spin, .animate-pulse')].map((s) => `a spinner (${s.getAttribute('aria-label') ?? s.className})`)];
  let left: string[] = [];
  for (let i = 0, quiet = 0; i < 400; i++) {
    left = loading();
    quiet = left.length ? 0 : quiet + 1;
    await pause(20);
    if (quiet === 2) return;
  }
  throw new Error(`Still loading: ${left.join(', ') || 'on and off'}. The page says: ${el.textContent}`);
};
/** What `find` gives, once it is there: a screen's code may still be loading, which nothing on the page shows. */
const until = async <T,>(find: () => T | null | undefined, what: string): Promise<T> => {
  for (let i = 0; i < 500; i++) {
    const found = find();
    if (found) return found;
    await pause(20);
  }
  throw new Error(`Never there: ${what}. The page says: ${el.textContent}`);
};
const open = async (path: string) => {
  el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  unmount = () => act(() => root.unmount());
  await act(async () => root.render(<StrictMode><ThemeProvider><LanguageProvider><MemoryRouter initialEntries={[path]}><AuthProvider><PullProvider><App /></PullProvider></AuthProvider></MemoryRouter></LanguageProvider></ThemeProvider></StrictMode>));
  await settle();
};
const type = async (find: () => Element | null | undefined, value: string) => {
  const field = await until(find, `the field for "${value}"`);
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const button = (label: string) => [...document.querySelectorAll('button')].filter((b) => (b.getAttribute('aria-label') ?? b.textContent?.trim()) === label).at(-1);
const press = async (label: string) => {
  const found = await until(() => button(label), label);
  await act(async () => found.click());
  await settle();
};
const text = () => document.body.textContent ?? '';
const atForm = () => !!el.querySelector('input[type=password]');
const signIn = async (token: string) => {
  await type(() => el.querySelector('input[placeholder^="https"]'), SCHOOL);
  await type(() => el.querySelector<HTMLInputElement>('input[type=password]'), token);
  await act(async () => el.querySelector('form')!.requestSubmit());
  await settle();
};
const writes = () => h.canvas.filter((c) => /messages$|add_message|entries$|submissions|conversations$/.test(c.url.pathname) && c.method !== 'GET').map((c) => [c.headers.get('Authorization') === `Bearer ${SAM}` ? 'Sam' : 'Ana', c.url.pathname.replace('/api/v1', ''), c.body.includes(TEXT)]);

const otherTab = {
  logsOut: async () => {
    markEnded(savedSession()!.session);
    localStorage.removeItem(STORAGE_KEY);
    await finishEndings(PROXY);
  },
  signsIn: (token: string) => beginSession(PROXY, { baseUrl: SCHOOL, token }, () => true),
};

const box = (label: RegExp) => [...document.querySelectorAll('textarea')].find((b) => label.test(b.getAttribute('aria-label') ?? '')) ?? null;
/** Where a student writes: how, how it is sent, and what is in the box. */
const places = {
  message: { path: '/messages/7', sent: '/conversations/7/add_message', write: () => type(() => box(/^Message$/), TEXT), send: () => press('Send'), there: () => box(/^Message$/)?.value },
  'new message': {
    path: '/messages/new?context_id=course_1&user_id=7',
    sent: '/conversations',
    write: () => type(() => box(/^Message$/), TEXT),
    send: () => press('Send'),
    there: () => box(/^Message$/)?.value,
  },
  discussion: { path: '/courses/1/discussions/92', sent: '/courses/1/discussion_topics/92/entries', write: () => type(() => box(/class/), TEXT), send: () => press('Send'), there: () => box(/class/)?.value },
  comment: { path: '/courses/1/assignments/5', sent: '/courses/1/assignments/5/submissions/1', write: () => type(() => box(/Write a reply/), TEXT), send: () => press('Send'), there: () => box(/Write a reply/)?.value },
  submission: {
    path: '/courses/1/assignments/6',
    sent: '/courses/1/assignments/6/submissions',
    write: async () => {
      await press('Text entry');
      await press('Open the editor' + 'Write your submission with the same tools as Canvas');
      await type(() => document.querySelector('[data-testid=editor]'), TEXT);
    },
    send: () => press('Submit'),
    there: () => (el.textContent!.includes(TEXT) ? TEXT : undefined),
  },
};
const each = Object.entries(places) as [string, (typeof places)[keyof typeof places]][];

beforeEach(async () => {
  Element.prototype.scrollIntoView = () => {}; // jsdom has none
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('courseline.welcome', 'done');
  localStorage.setItem('theme', 'light');
  for (const [k, v] of Object.entries({ VITE_CANVAS_BASE_URL: '', VITE_CANVAS_API_TOKEN: '', VITE_USE_DEV_PROXY: '', VITE_CANVAS_PROXY_URL: PROXY })) vi.stubEnv(k, v);
  let key: CryptoKey | undefined;
  setKeyStore({ get: async () => key, put: async (k) => void (key = k) });
  forgetUnsent(null);
  refuse = null;
  revoked = false;
  essayTypes.splice(0, 9, 'online_text_entry');
  const essay = { ...lab, id: 6, name: 'Essay', submission_types: essayTypes, submission: { workflow_state: 'unsubmitted' } };
  const said = { id: 1, author_id: 7, body: 'Hello', created_at: '2026-10-01T10:00:00Z' };
  const talk = { id: 7, subject: 'Lab', participants: [{ id: 1, name: 'Sam' }, { id: 7, name: 'Prof' }], messages: [said], last_message: 'Hello', message_count: 1, workflow_state: 'read' };
  const topic = { ...(routes['/api/v1/courses/1/discussion_topics'] as object[])[0], permissions: { reply: true, attach: true } };
  const more: Record<string, unknown> = {
    '/api/v1/courses/1/assignments/6': essay,
    '/api/v1/courses/1/assignments/6/submissions/self': essay.submission,
    '/api/v1/courses/1/discussion_topics/92': topic,
    '/api/v1/courses/1/discussion_topics/92/view': { participants: [], view: [], unread_entries: [], new_entries: [] },
    '/api/v1/courses/1/pages/syllabus': { ...syllabus, editing_roles: 'teachers,students' },
    '/api/v1/courses/1/pages': [{ ...syllabus, editing_roles: 'teachers,students' }],
    '/api/v1/courses/1/quizzes/40': { id: 40, title: 'Gases', quiz_type: 'assignment', allowed_attempts: 2, question_count: 1, points_possible: 1, question_types: ['multiple_choice_question'] },
    '/api/v1/courses/1/quizzes/40/submissions': { quiz_submissions: [{ id: 900, quiz_id: 40, user_id: 1, attempt: 1, validation_token: 'tok', workflow_state: 'untaken' }] },
    '/api/v1/quiz_submissions/900/questions': { quiz_submission_questions: [{ id: 101, position: 1, question_type: 'multiple_choice_question', question_text: '<p>Two plus two?</p>', points_possible: 1, answers: [{ id: 1, text: 'Three' }, { id: 2, text: 'Four' }] }] },
    '/api/v1/conversations': [talk],
    '/api/v1/conversations/7': talk,
  };
  h = installHosted(({ url, headers, init }) => {
    const token = headers.authorization?.replace('Bearer ', '');
    if (revoked || (token !== SAM && token !== ANA)) return json({ errors: [{ message: 'Invalid access token.' }] }, { status: 401 });
    const me = token === SAM ? { id: 1, name: 'Sam' } : { id: 2, name: 'Ana' };
    if (/\/users\/self(\/profile)?$/.test(url.pathname)) return json(me);
    if (init?.method && init.method !== 'GET' && refuse) return json({ message: 'no' }, { status: refuse });
    if (init?.method && init.method !== 'GET') return json(url.pathname.endsWith('/conversations') ? [talk] : { id: 900, messages: [{ ...said, id: 2 }], message: TEXT, user_id: 1, workflow_state: 'submitted' });
    if (url.pathname === '/api/graphql') return json({ data: {} });
    const body = more[url.pathname] ?? fakeCanvasAnswer(url);
    return body === undefined ? json([]) : json(body);
  });
  const proxied = globalThis.fetch;
  const mine = (asking = new Set());
  vi.stubGlobal('fetch', async (...of: Parameters<typeof fetch>) => {
    const request = { path: `${of[1]?.method ?? 'GET'} ${new URL(of[0] instanceof Request ? of[0].url : String(of[0]), location.href).pathname}` };
    mine.add(request);
    try {
      return await proxied(...of);
    } finally {
      mine.delete(request);
    }
  });
  h.env = { TOKEN_KEY: testKey(7) };
  await otherTab.signsIn(SAM);
});
afterEach(async () => {
  await bodyEnded();
  unmount();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  setKeyStore(null);
  forgetCookieKey();
});

describe.each(each)('%s', (_name, place) => {
  const begin = async () => {
    await open(place.path);
    await place.write();
    expect(place.there()).toBe(TEXT);
  };
  const once = [['Sam', place.sent, true]];

  it('the same student signed in again: sent once, without a word', async () => {
    await begin();
    await otherTab.logsOut();
    await otherTab.signsIn(SAM);
    await place.send();
    expect(atForm()).toBe(false);
    expect(writes()).toEqual(once);
    expect(text()).not.toMatch(/sign-in|before is back/);
  });

  it('logged out: kept, said, and back in its box for the same student, once', async () => {
    await begin();
    await otherTab.logsOut();
    await place.send();
    expect([atForm(), writes()]).toEqual([true, []]);
    expect(text()).toContain('What was typed here has not been sent.');
    expect(text()).not.toContain(TEXT);
    await signIn(SAM);
    expect(place.there()).toBe(TEXT);
    expect(writes()).toEqual([]);
    await place.send();
    expect(writes()).toEqual(once);
  });

  it('a second one after one was sent is kept just the same', async () => {
    if (place.path.endsWith('new?context_id=course_1&user_id=7') || place.path.endsWith('assignments/6')) return; // these end once sent
    await begin();
    await otherTab.logsOut();
    await otherTab.signsIn(SAM);
    await place.send();
    expect(writes()).toEqual(once);
    await place.write();
    await otherTab.logsOut();
    await place.send();
    expect([atForm(), text().includes('has not been sent')]).toEqual([true, true]);
    await signIn(SAM);
    expect(place.there()).toBe(TEXT);
  });

  it('another student: never shown or sent, and back for the first one', async () => {
    await begin();
    await otherTab.logsOut();
    await otherTab.signsIn(ANA);
    await place.send();
    expect(atForm()).toBe(false);
    expect(text()).toContain('Another student signed in in another tab');
    expect(text()).toContain('typed something that was not sent');
    expect(text() + [...document.querySelectorAll('textarea')].map((b) => b.value).join()).not.toContain(TEXT);
    expect(writes()).toEqual([]);
    await otherTab.logsOut();
    if (!atForm()) await press('Log out');
    await signIn(SAM);
    expect(place.there()).toBe(TEXT);
    await place.send();
    expect(writes()).toEqual(once);
  });
});

it('a file attached stays with the text, and goes up once', async () => {
  const { comment } = places;
  await open(comment.path);
  await comment.write();
  const pick = async () => {
    const input = el.querySelector<HTMLInputElement>('form input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [new File(['data'], 'notes.txt')], configurable: true });
    await act(async () => void input.dispatchEvent(new Event('change', { bubbles: true })));
  };
  await pick();
  await otherTab.logsOut();
  await comment.send();
  await signIn(SAM);
  expect([comment.there(), text().includes('notes.txt')]).toEqual([TEXT, true]);
  await otherTab.logsOut();
  await otherTab.signsIn(SAM);
  h.canvas = [];
  await comment.send();
  expect(h.canvas.filter((c) => c.method === 'POST' && c.url.pathname.endsWith('/files'))).toHaveLength(1);
});

/** Forms that are opened first: the text is there when the same is opened again. */
const forms = {
  'a page being edited': { path: '/courses/1', open: () => press('Edit page'), field: () => document.querySelector<HTMLTextAreaElement>('[data-testid=editor]') },
  'a calendar event': { path: '/calendar', open: () => press('New event'), field: () => document.querySelector<HTMLInputElement>('input[aria-label="Event title"]') },
  'a calendar note': {
    path: '/calendar',
    open: async () => {
      await press('New event');
      await press('Note');
    },
    field: () => document.querySelector<HTMLInputElement>('input[aria-label=Note]'),
  },
};
const lookedAt = async () => {
  await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
  await settle();
};

describe.each(Object.entries(forms))('%s, when only looking at the tab again notices it', (_name, form) => {
  it('logged out: said, and there again', async () => {
    await open(form.path);
    await form.open();
    await type(() => form.field(), TEXT);
    await otherTab.logsOut();
    await lookedAt();
    expect([atForm(), text().includes('has not been sent')]).toEqual([true, true]);
    await signIn(SAM);
    await form.open();
    expect(form.field()!.value).toContain(TEXT);
  });

  it('the same student signed in again: stays open', async () => {
    await open(form.path);
    await form.open();
    await type(() => form.field(), TEXT);
    await otherTab.logsOut();
    await otherTab.signsIn(SAM);
    await lookedAt();
    expect(form.field()!.value).toContain(TEXT);
  });
});

describe('a course’s nickname half typed', () => {
  const nickname = () => (JSON.parse(localStorage.getItem('courseline.course-styles') ?? '{}') as Record<string, { nickname?: string }>)[1]?.nickname;
  const sent = () => h.canvas.filter((c) => /course_nicknames/.test(c.url.pathname) && c.method !== 'GET');
  const write = async () => {
    localStorage.setItem('courseline.sync-course-styles', '1'); // in step with Canvas
    await open('/settings?tab=courses');
    const course = await until(() => el.querySelector<HTMLButtonElement>('button[aria-label^="Change the name, color and icon of"]'), 'the course');
    await act(async () => course.click());
    await type(() => el.querySelector('input[maxlength]'), 'Half ty');
    expect(el.querySelector<HTMLInputElement>('input[maxlength]')!.value).toBe('Half ty');
  };

  it('is saved when the student goes to another page', async () => {
    await write();
    await act(async () => el.querySelector<HTMLElement>('a[href="/"]')!.click());
    await settle();
    expect([nickname(), sent().length]).toEqual(['Half ty', 1]);
  });

  it('is dropped when the sign-in ends in another tab', async () => {
    await write();
    await otherTab.logsOut();
    await lookedAt();
    expect([atForm(), nickname(), sent()]).toEqual([true, undefined, []]);
  });

  it('is dropped when another student takes the tab over', async () => {
    await write();
    await otherTab.logsOut();
    await otherTab.signsIn(ANA);
    await lookedAt();
    expect(text()).toContain('Another student signed in in another tab');
    expect([atForm(), nickname(), sent()]).toEqual([false, undefined, []]);
  });
});

describe('the form of a tab whose sign-in ended', () => {
  const { message } = places;
  const noticed = async () => {
    await act(async () => void window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY })));
    await settle();
  };
  const ended = async () => {
    await open(message.path);
    await message.write();
    await otherTab.logsOut();
    await noticed();
    expect([atForm(), text().includes('It is lost if this page is reloaded or closed.')]).toEqual([true, true]);
  };

  it.each([['at once', noticed], ['when looked at', lookedAt]])('goes on by itself with the same student’s next sign-in elsewhere, %s', async (_when, notice) => {
    await ended();
    await otherTab.signsIn(SAM);
    await notice();
    expect([atForm(), message.there(), writes()]).toEqual([false, TEXT, []]);
    expect(text()).not.toMatch(/Another student|logged out in another tab/);
    await message.send();
    expect(writes()).toEqual([['Sam', message.sent, true]]);
  });

  it('goes on as another student, and says so', async () => {
    await ended();
    await otherTab.signsIn(ANA);
    await noticed();
    expect(atForm()).toBe(false);
    expect(text()).toContain('Another student signed in in another tab');
    expect(text()).toContain('typed something that was not sent');
    expect([message.there(), writes()]).toEqual(['', []]);
  });

  it('stays while something is typed in it', async () => {
    await ended();
    await type(() => el.querySelector<HTMLInputElement>('input[type=password]'), '1234~');
    await otherTab.signsIn(SAM);
    await noticed();
    expect([atForm(), el.querySelector<HTMLInputElement>('input[type=password]')!.value]).toEqual([true, '1234~']);
    await type(() => el.querySelector<HTMLInputElement>('input[type=password]'), '');
    await lookedAt();
    expect([atForm(), message.there()]).toEqual([false, TEXT]);
  });

  it('stays after a log out pressed in this tab', async () => {
    await open(message.path);
    await press('Log out');
    await otherTab.signsIn(SAM);
    await noticed();
    await lookedAt();
    expect(atForm()).toBe(true);
  });
});

it('a file chosen for a submission stays, and is handed in once', async () => {
  essayTypes.splice(0, 9, 'online_upload');
  await open('/courses/1/assignments/6');
  const input = el.querySelector<HTMLInputElement>('input[aria-label="Choose files to submit"]')!;
  Object.defineProperty(input, 'files', { value: [new File(['data'], 'essay.txt')], configurable: true });
  await act(async () => void input.dispatchEvent(new Event('change', { bubbles: true })));
  await otherTab.logsOut();
  await lookedAt();
  expect([atForm(), text().includes('has not been sent')]).toEqual([true, true]);
  await signIn(SAM);
  expect(text()).toContain('essay.txt');
  h.canvas = [];
  await press('Submit');
  expect(h.canvas.filter((c) => c.method === 'POST' && c.url.pathname.endsWith('/files'))).toHaveLength(1);
});

describe('without another tab', () => {
  it.each([
    ['the server’s key was changed', () => void (h.env = { TOKEN_KEY: testKey(9) }), () => {}],
    ['Canvas revoked the token', () => void (revoked = true), () => void (revoked = false)],
  ])('%s: said, and back for the same student', async (_what, end, mend) => {
    await open(places.message.path);
    await places.message.write();
    end();
    await lookedAt();
    expect([atForm(), text().includes('has not been sent')]).toEqual([true, true]);
    mend();
    await signIn(SAM);
    expect([places.message.there(), writes()]).toEqual([TEXT, []]);
  });
});

describe('a quiz answer', () => {
  const four = () => el.querySelectorAll<HTMLInputElement>('input[type=radio]')[1];
  const answers = () => h.canvas.filter((c) => c.method === 'POST' && c.url.pathname.endsWith('/quiz_submissions/900/questions')).map((c) => [c.headers.get('Authorization') === `Bearer ${SAM}` ? 'Sam' : 'Ana', c.body.includes('"answer":2')]);
  const begin = async () => {
    forgetAttempts();
    await open('/courses/1/quizzes/40/take');
    await press('Resume attempt');
    await otherTab.logsOut();
  };
  const answer = async () => {
    await act(async () => four().click());
    await settle();
  };

  it('goes on with the same student', async () => {
    await begin();
    await otherTab.signsIn(SAM);
    await answer();
    expect([atForm(), answers()]).toEqual([false, [['Sam', true]]]);
  });

  it('is kept when logged out, and saved when the same student is back', async () => {
    await begin();
    await answer();
    expect([atForm(), answers(), text().includes('has not been sent')]).toEqual([true, [], true]);
    await signIn(SAM);
    if (!four()) await press('Resume attempt');
    expect(four().checked).toBe(true);
    await settle();
    expect(answers()).toContainEqual(['Sam', true]);
    expect(text()).not.toContain('has not been sent');
  });

  it('never goes to another student', async () => {
    await begin();
    await otherTab.signsIn(ANA);
    await answer();
    expect([text().includes('typed something that was not sent'), answers()]).toEqual([true, []]);
  });
});

describe('a request', () => {
  const { message } = places;
  it('that Canvas may have had is never made again', async () => {
    await open(message.path);
    await message.write();
    for (const status of [401, 500, 403]) {
      refuse = status;
      await message.send();
    }
    expect(writes()).toHaveLength(3); // one for each press
    // Refused by the proxy, and then lost with the new sign-in: not a third time.
    refuse = null;
    await otherTab.logsOut();
    await otherTab.signsIn(SAM);
    h.canvas = [];
    refuse = 500;
    await message.send();
    expect([writes().length, message.there()]).toEqual([1, TEXT]);
  });

  it('stays with its text while Canvas cannot be asked who signed in', async () => {
    await open(message.path);
    await message.write();
    await otherTab.logsOut();
    await otherTab.signsIn(SAM);
    h.broken = (path) => (path.endsWith('/users/self/profile') ? new Response('', { status: 502 }) : undefined);
    await message.send();
    expect([atForm(), message.there(), writes()]).toEqual([false, TEXT, []]);
    h.broken = null;
    await message.send();
    expect(writes()).toEqual([['Sam', message.sent, true]]);
  });

  it('of the first student, still waiting when another has signed in here, is not sent with that sign-in', async () => {
    await open(message.path);
    await message.write();
    let wake = () => {};
    const real = globalThis.fetch;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST' && String(url).includes('add_message')) await new Promise<void>((r) => (wake = r));
      return real(url, init);
    });
    await act(async () => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Send')!.click());
    await otherTab.logsOut();
    await otherTab.signsIn(ANA);
    await press('Mark as unread'); // asks Canvas, and so finds out
    expect(text()).toContain('Another student signed in in another tab');
    await act(async () => wake());
    await settle();
    expect(writes()).toEqual([]);
    expect(text()).not.toContain(TEXT);
  });
});

it('the language chosen at the sign-in form: what is typed stays, nothing of it is written anywhere, and the app keeps it', async () => {
  localStorage.clear();
  localStorage.setItem('courseline.welcome', 'done');
  await open('/courses');
  const fields = () => [...el.querySelectorAll('input')].map((i) => i.value);
  await type(() => el.querySelector('input[placeholder^="https"]'), 'school.instructure.com');
  await type(() => el.querySelector<HTMLInputElement>('input[type=password]'), SAM);
  const before = fields();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })); // the dropdown asks
  const field = el.querySelector('input[type=password]');
  await choose(dropdown('Language')!, 'Español');
  expect(text()).toContain('Iniciar sesión');
  expect(fields()).toEqual(before);
  expect(el.querySelector('input[type=password]')).toBe(field); // the same field, not a new one filled in
  expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie])).not.toContain('SAMSECRET');
  await act(async () => el.querySelector('form')!.requestSubmit());
  await settle();
  expect([atForm(), localStorage.getItem('courseline.language')]).toEqual([false, 'es']);
  expect(el.querySelector('[title="Cerrar sesión"]')).not.toBeNull();
  await press('Cerrar sesión');
  expect(text()).toContain('Iniciar sesión');
  await choose(dropdown('Idioma')!, 'English');
});

it('Courseline’s server down at the start: still signed in, and no word of the student’s connection', async () => {
  h.serverDown = true;
  await open('/courses');
  expect(text()).toContain('You are still signed in. Courseline just cannot get your courses right now.');
  expect(text()).toContain('Courseline’s server cannot be reached right now. Your connection works.');
  expect(text()).not.toContain('Check your connection');
});

it('logging out in this tab asks first, and leaves nothing behind', async () => {
  await open(places.message.path);
  await places.message.write();
  await press('Log out');
  expect(text()).toContain('You typed something that was not sent. Logging out deletes it.');
  await press('Keep working');
  expect([atForm(), places.message.there()]).toEqual([false, TEXT]);
  await press('Log out');
  await press('Log out'); // in the question
  expect(atForm()).toBe(true);
  expect(text()).not.toContain('has not been sent');
  await signIn(SAM);
  expect(places.message.there()).toBe('');
  expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).not.toContain(TEXT);
});
