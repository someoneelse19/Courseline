// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiscussionTopic } from '../api/types';
import { ArrangedTopics } from './ArrangedTopics';
import { stubPhone } from '../test/phoneScreen';
import { choose, dropdown } from '../test/select';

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
  vi.unstubAllGlobals();
});

const topic = (id: number, title: string, posted_at: string): DiscussionTopic => ({ id, title, posted_at });
const four = [topic(1, 'Lab report', '2026-11-02T10:00:00Z'), topic(2, 'Exam questions', '2026-12-01T10:00:00Z'), topic(3, 'Café chat', '2026-10-01T10:00:00Z'), topic(4, 'Intro', '2026-09-10T10:00:00Z')];
const show = (topics: DiscussionTopic[]) =>
  act(async () => root.render(<MemoryRouter><ArrangedTopics topics={topics}>{(shown) => <ol>{shown.map((x) => <li key={x.id}>{x.title}</li>)}</ol>}</ArrangedTopics></MemoryRouter>));
const titles = () => [...host.querySelectorAll('li')].map((li) => li.textContent);
const setValue = (el: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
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
    const order = dropdown('Sort discussions')!;
    expect(search.getAttribute('aria-label')).toBe('Search discussions');
    expect(titles()).toEqual(['Lab report', 'Exam questions', 'Café chat', 'Intro']);
    await choose(order, 'Newest first');
    expect(titles()).toEqual(['Exam questions', 'Lab report', 'Café chat', 'Intro']);
    await choose(order, 'Title');
    expect(titles()).toEqual(['Café chat', 'Exam questions', 'Intro', 'Lab report']);
    await setValue(search, 'cafe');
    expect(titles()).toEqual(['Café chat']);
    await setValue(search, 'zebra');
    expect(titles()).toEqual([]);
    expect(host.textContent).toContain('Nothing matches “zebra”.');
  });

  it('has the order after the list on a phone', async () => {
    stubPhone();
    await show(four);
    const order = dropdown('Sort discussions')!;
    expect(host.querySelector('ol')!.compareDocumentPosition(order) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await choose(order, 'Title');
    expect(titles()).toEqual(['Café chat', 'Exam questions', 'Intro', 'Lab report']);
  });
});
