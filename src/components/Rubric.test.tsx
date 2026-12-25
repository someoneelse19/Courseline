// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCanvasApi } from '../api/canvas/createCanvasApi';
import type { RubricCriterion } from '../api/types';
import { setLanguage } from '../i18n';
import { answer, question } from '../test/question';
import { installFetch, json } from '../test/fakeFetch';
import { RubricForm, RubricView } from './Rubric';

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
  setLanguage('en');
  vi.unstubAllGlobals();
});

const criteria: RubricCriterion[] = [
  { id: '_a', description: 'Argument', long_description: 'Is it convincing?', points: 4, ratings: [{ id: 'a4', description: 'Strong', points: 4 }, { id: 'a0', description: 'Weak', points: 0 }] },
];
const type = (el: HTMLInputElement | HTMLTextAreaElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);

describe('RubricView', () => {
  it('marks the chosen rating (found by name when there is no id) and shows the comment', async () => {
    await act(async () => root.render(<RubricView criteria={criteria} scores={{ _a: { points: 0, description: 'Weak', comments: 'Needs sources' } }} />));
    const chosen = [...host.querySelectorAll('span')].find((s) => s.className.includes('ring-1'));
    expect(chosen?.textContent).toBe('Weak · 0');
    expect(host.textContent).toContain('0 / 4 pts');
    expect(host.textContent).toContain('“Needs sources”');
  });

  it('leaves the points out when the teacher hides them', async () => {
    await act(async () => root.render(<RubricView criteria={criteria} scores={undefined} hidePoints />));
    expect(host.textContent).not.toContain('pts');
    expect(host.textContent).toContain('Strong');
    expect(host.textContent).not.toContain('Strong · 4');
  });
});

describe('RubricForm', () => {
  it('sends points and a comment on a free-form rubric (no ratings to pick)', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await act(async () => root.render(<RubricForm keepAs="rubric" criteria={criteria} freeForm submitLabel="Send" onSubmit={onSubmit} />));
    expect(button('Strong · 4')).toBeUndefined();
    await act(async () => void button('Send')!.click());
    expect(host.textContent).toContain('Give this criterion points.');
    await type(host.querySelector<HTMLInputElement>('input[inputmode=decimal]')!, '3.5');
    await act(async () => void button('Add a comment')!.click());
    await type(host.querySelector('textarea')!, 'Good start');
    await act(async () => void button('Send')!.click());
    expect(onSubmit).toHaveBeenCalledWith({ _a: { points: 3.5, comments: 'Good start' } });
  });

  it.each(['8,5', '8.5'])('sends the points typed as %s to Canvas as the number 8.5', async (typed) => {
    setLanguage('es');
    const { calls } = installFetch(({ url }) => (url.pathname.includes('/rubric_assessments') ? json({ id: 5 }) : undefined));
    const api = createCanvasApi({ baseUrl: 'https://school.test', token: 'T' });
    const outOfTen = [{ ...criteria[0], points: 10 }];
    await act(async () => root.render(<RubricForm keepAs="rubric" criteria={outOfTen} freeForm submitLabel="Send" onSubmit={async (scores) => void (await api.assessWithRubric(1, 31, { userId: 7 }, 'peer_review', scores))} />));
    const field = host.querySelector<HTMLInputElement>('input[inputmode=decimal]')!;
    await type(field, typed);
    expect(field.value).toBe(typed);
    expect(host.textContent).toContain('8,5 / 10');
    await act(async () => void button('Send')!.click());
    expect(JSON.parse(String(calls[0].init?.body)).rubric_assessment.criterion__a).toEqual({ points: 8.5 });
  });

  it('writes the points of ratings and of a range with the decimal mark of the language', async () => {
    setLanguage('es');
    const range = [{ ...criteria[0], points: 4.5, criterion_use_range: true, ratings: [{ id: 'a4', description: 'Strong', points: 4.5 }] }];
    await act(async () => root.render(<RubricForm keepAs="rubric" criteria={range} submitLabel="Send" onSubmit={vi.fn()} />));
    await act(async () => void button('Strong · 4,5')!.click());
    expect(host.querySelector<HTMLInputElement>('input[inputmode=decimal]')!.value).toBe('4,5');
    expect(host.querySelector('legend')!.textContent).toContain('4,5 pts');
  });

  it("shows Canvas's refusal and keeps what was filled in", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('You may not assess this.'));
    const onCancel = vi.fn();
    await act(async () => root.render(<RubricForm keepAs="rubric" criteria={criteria} submitLabel="Send" onSubmit={onSubmit} onCancel={onCancel} />));
    await act(async () => void button('Weak · 0')!.click());
    await act(async () => void button('Send')!.click());
    expect(host.textContent).toContain('You may not assess this.');
    expect(button('Weak · 0')?.getAttribute('aria-pressed')).toBe('true');
    await act(async () => void button('Cancel')!.click());
    expect(await answer('Keep working')).toBe('Discard what you typed?');
    expect(onCancel).not.toHaveBeenCalled();
    await act(async () => void button('Cancel')!.click());
    await answer('Discard');
    expect(onCancel).toHaveBeenCalled();
  });

  it('closes at once on Cancel when the rating chosen was cleared again', async () => {
    const onCancel = vi.fn();
    await act(async () => root.render(<RubricForm keepAs="rubric" criteria={criteria} submitLabel="Send" onSubmit={vi.fn()} onCancel={onCancel} />));
    await act(async () => void button('Weak · 0')!.click());
    await act(async () => void button('Weak · 0')!.click());
    await act(async () => void button('Cancel')!.click());
    expect(question()).toBeNull();
    expect(onCancel).toHaveBeenCalled();
  });

  it('closes at once on Cancel when nothing was changed', async () => {
    const onCancel = vi.fn();
    await act(async () => root.render(<RubricForm keepAs="rubric" criteria={criteria} initial={{ _a: { points: 4, comments: 'Good' } }} submitLabel="Send" onSubmit={vi.fn()} onCancel={onCancel} />));
    await act(async () => void button('Cancel')!.click());
    expect(question()).toBeNull();
    expect(onCancel).toHaveBeenCalled();
  });
});
