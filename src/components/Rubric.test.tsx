// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RubricCriterion } from '../api/types';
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
    await act(async () => root.render(<RubricForm criteria={criteria} freeForm submitLabel="Send" onSubmit={onSubmit} />));
    expect(button('Strong · 4')).toBeUndefined();
    await act(async () => void button('Send')!.click());
    expect(host.textContent).toContain('Give this criterion points.');
    await type(host.querySelector<HTMLInputElement>('input[type=number]')!, '3.5');
    await act(async () => void button('Add a comment')!.click());
    await type(host.querySelector('textarea')!, 'Good start');
    await act(async () => void button('Send')!.click());
    expect(onSubmit).toHaveBeenCalledWith({ _a: { points: 3.5, comments: 'Good start' } });
  });

  it("shows Canvas's refusal and keeps what was filled in", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('You may not assess this.'));
    const onCancel = vi.fn();
    await act(async () => root.render(<RubricForm criteria={criteria} submitLabel="Send" onSubmit={onSubmit} onCancel={onCancel} />));
    await act(async () => void button('Weak · 0')!.click());
    await act(async () => void button('Send')!.click());
    expect(host.textContent).toContain('You may not assess this.');
    expect(button('Weak · 0')?.getAttribute('aria-pressed')).toBe('true');
    await act(async () => void button('Cancel')!.click());
    expect(onCancel).toHaveBeenCalled();
  });
});
