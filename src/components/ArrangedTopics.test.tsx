// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DiscussionTopic } from '../api/types';
import { ArrangedTopics } from './ArrangedTopics';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const topic = (id: number, title: string, posted_at: string): DiscussionTopic => ({ id, title, posted_at });
const four = [topic(1, 'Lab report', '2026-11-02T10:00:00Z'), topic(2, 'Exam questions', '2026-12-01T10:00:00Z'), topic(3, 'Café chat', '2026-10-01T10:00:00Z'), topic(4, 'Intro', '2026-09-10T10:00:00Z')];
const show = (topics: DiscussionTopic[]) =>
  act(async () => root.render(<MemoryRouter><ArrangedTopics topics={topics}>{(shown) => <ol>{shown.map((x) => <li key={x.id}>{x.title}</li>)}</ol>}</ArrangedTopics></MemoryRouter>));
const titles = () => [...host.querySelectorAll('li')].map((li) => li.textContent);
const setValue = (el: HTMLInputElement | HTMLSelectElement, value: string) =>
  act(async () => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
  });

describe('ArrangedTopics', () => {
  it('offers no search or order for a short list', async () => {
    await show(four.slice(0, 3));
    expect(host.querySelector('input')).toBeNull();
    expect(titles()).toEqual(['Lab report', 'Exam questions', 'Café chat']);
  });

  it('searches as the student types, sorts, and says when nothing matches', async () => {
    await show(four);
    const search = host.querySelector<HTMLInputElement>('input[type="search"]')!;
    const order = host.querySelector<HTMLSelectElement>('select')!;
    expect(search.getAttribute('aria-label')).toBe('Search discussions');
    expect(titles()).toEqual(['Lab report', 'Exam questions', 'Café chat', 'Intro']);
    await setValue(order, 'newest');
    expect(titles()).toEqual(['Exam questions', 'Lab report', 'Café chat', 'Intro']);
    await setValue(order, 'title');
    expect(titles()).toEqual(['Café chat', 'Exam questions', 'Intro', 'Lab report']);
    await setValue(search, 'cafe');
    expect(titles()).toEqual(['Café chat']);
    await setValue(search, 'zebra');
    expect(titles()).toEqual([]);
    expect(host.textContent).toContain('Nothing matches “zebra”.');
  });
});
