// @vitest-environment jsdom
// Where the reply box of a post's page goes (hooks/useCardBox.ts), on a page laid out by hand: jsdom has no layout.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DiscussionTopic, TopicReply } from '../api/types';
import { TopicReplies } from './TopicReplies';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const api = { postReply: vi.fn(), getAnnouncements: vi.fn(), getDiscussions: vi.fn(), getDiscussionTopic: vi.fn() };
vi.mock('../context/AuthContext', () => ({ useApi: () => api, useAuth: () => ({ source: 'token', baseUrl: 'https://school.test', user: { id: '42' } }) }));
vi.mock('../context/DataContext', () => ({ useQueryStore: () => ({ get: () => undefined, load: vi.fn() }) }));
vi.mock('../hooks/useReadState', () => ({ useFreshReplies: () => new Set() }));
let replies: TopicReply[] = [];
vi.mock('../hooks/useCanvasData', () => ({
  useTopicReplies: () => ({ data: replies, error: undefined, refetch: vi.fn() }),
  useMentionable: () => [],
}));

const html = document.documentElement;
/** The page, in px: the frame's height, and the card's place in what `main` scrolls. The tabs end at 90. */
let shell = 800;
let card = { top: 500, height: 160 };
let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
let resized: () => void;

const main = () => host.querySelector('main')!;
const box = () => host.querySelector<HTMLElement>('.sticky')!;
const cardTop = () => card.top - main().scrollTop;
const cardEnd = () => cardTop() + card.height;
/** The lowest the box may end: `main`'s 16 px of padding over the frame's end. */
const edge = () => shell - 16;
/** Far under the screen, so never stuck. */
const loose = () => parseFloat(box().style.bottom) < -1000;
const layOut = () => act(async () => resized());

beforeEach(() => {
  shell = 800;
  card = { top: 500, height: 160 };
  replies = [];
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal('ResizeObserver', class {
    constructor(run: () => void) {
      if (/place/.test(run.name)) resized = run;
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  const height = (el: Element) => (el.matches('.app-shell') ? shell : el.matches('section') ? card.height : el.matches('.sticky') ? 66 : el.matches('header') ? 50 : 0);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return height(this);
  });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const [top, bottom] = this.matches('main') ? [40, shell] : this.matches('section') ? [cardTop(), cardEnd()] : this.matches('.sticky') ? [cardEnd() - 66, cardEnd()] : [0, height(this)];
    return { top, bottom, height: bottom - top } as DOMRect;
  });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  html.removeAttribute('style');
  for (const name of ['data-keyboard', 'data-viewport-moving']) html.removeAttribute(name);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const topic = { id: 91, title: 'Midterm moved', permissions: { attach: true } } as unknown as DiscussionTopic;
const render = (onPanel?: boolean) =>
  act(async () =>
    root.render(
      <MemoryRouter>
        <div className="app-shell">
          <main style={{ overflowY: 'auto', padding: '16px' }}>
            <header data-course-header="" style={{ position: 'sticky', top: '-16px' }} />
            <section>
              <TopicReplies context={1} topic={topic} onPanel={onPanel} />
            </section>
          </main>
        </div>
      </MemoryRouter>,
    ),
  );
const tap = () => act(async () => host.querySelector('textarea')!.focus());
/** The keyboard on its way: the frame is `now` px tall, and ends at `to`. */
const keyboard = async (now: number, to = 400) => {
  shell = now;
  html.setAttribute('data-keyboard', '');
  html.setAttribute('data-viewport-moving', 'open');
  html.style.setProperty('--app-height', `${to}px`);
  await layOut();
};

it('is simply the end of a card that fits on the screen, also where the page has more above it', async () => {
  card.top = 700; // its end is under the fold
  await render();
  expect(loose()).toBe(true);
});

it('is stuck to the bottom of the screen in a card taller than the room under the tabs', async () => {
  card.height = edge() - 90 + 1;
  await render();
  expect(box().style.bottom).toBe('0px');
});

it('brings the whole card over the keyboard, a part of the way with each frame', async () => {
  await render();
  await tap();
  expect(main().scrollTop).toBe(0);
  await keyboard(700);
  const first = main().scrollTop;
  expect(first).toBeGreaterThan(0);
  expect(cardEnd()).toBeLessThanOrEqual(edge());
  await keyboard(500);
  expect(main().scrollTop).toBeGreaterThan(first);
  expect(cardEnd()).toBeLessThanOrEqual(edge());
  await keyboard(400);
  expect(cardEnd()).toBe(edge());
  expect(cardTop()).toBeGreaterThanOrEqual(90);
  expect(loose()).toBe(true);
});

it('brings the heading back from behind the tabs as well', async () => {
  card.top = 60;
  await render();
  main().scrollTop = 40; // 70 px of it are out of sight
  await layOut();
  await tap();
  await keyboard(600);
  expect(cardTop()).toBe(55); // halfway
  await keyboard(400);
  expect(cardTop()).toBe(90);
});

it('leaves someone in the middle of a long thread where they are', async () => {
  card = { top: 300, height: 3000 };
  await render();
  main().scrollTop = 900;
  await tap();
  for (const now of [700, 500, 400]) await keyboard(now);
  expect(main().scrollTop).toBe(900);
  expect(box().style.bottom).toBe('0px');
});

it('keeps the end of a long thread in view, not under the box', async () => {
  card = { top: 300, height: 3000 };
  await render();
  main().scrollTop = 3300 - edge();
  await layOut();
  await tap();
  for (const now of [700, 500, 400]) {
    await keyboard(now);
    expect(cardEnd()).toBeCloseTo(edge(), 5);
  }
  card.height += 60; // three more lines in the box
  await layOut();
  expect(cardEnd()).toBeCloseTo(edge(), 5);
});

it('becomes stuck in step with the keyboard when the card no longer fits, and loose again with it gone', async () => {
  card = { top: 200, height: 500 };
  await render();
  expect(loose()).toBe(true);
  await tap();
  await keyboard(700);
  expect(box().style.bottom).toBe('0px'); // from the first frame on
  await keyboard(400);
  expect(cardEnd()).toBe(edge()); // its end was in view, and stays so
  html.removeAttribute('data-viewport-moving');
  await layOut();
  await act(async () => (document.activeElement as HTMLElement).blur());
  html.removeAttribute('data-keyboard');
  html.style.removeProperty('--app-height');
  html.setAttribute('data-viewport-moving', 'close');
  shell = 500;
  await layOut();
  expect(loose()).toBe(false); // it goes down with the frame first
  shell = 800;
  await layOut();
  html.removeAttribute('data-viewport-moving');
  await act(async () => vi.advanceTimersByTime(500));
  expect(loose()).toBe(true);
});

it('comes into view smoothly after "Reply" on a message, without the browser jumping to it', async () => {
  replies = [{ id: 900, author_id: 5, author: 'Ana Perez', created_at: '2026-10-02T10:00:00Z', message: '', attachments: [] }];
  card.top = 700; // the box is under the fold
  await render();
  const scrollBy = vi.fn();
  main().scrollBy = scrollBy as unknown as typeof scrollBy & Element['scrollBy'];
  const focus = vi.spyOn(HTMLTextAreaElement.prototype, 'focus');
  await act(async () => [...host.querySelectorAll('button')].find((b) => b.getAttribute('aria-label')?.startsWith('Reply to '))!.click());
  expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  await act(async () => vi.advanceTimersByTime(0));
  expect(scrollBy).toHaveBeenCalledWith({ top: cardEnd() - edge(), behavior: 'smooth' });
});

it('does not move the page for a box in view on a computer', async () => {
  card.top = 60; // the heading is behind the tabs
  await render();
  const scrollBy = vi.fn();
  main().scrollBy = scrollBy as unknown as typeof scrollBy & Element['scrollBy'];
  await tap();
  await act(async () => vi.advanceTimersByTime(1000));
  expect(scrollBy).not.toHaveBeenCalled();
});

it('stays as it was in an opened post of a list', async () => {
  await render(true);
  expect(box()).toBeNull();
  expect(host.querySelector('textarea')).not.toBeNull();
  expect(host.querySelector('[data-rides-itself]')).toBeNull();
});
