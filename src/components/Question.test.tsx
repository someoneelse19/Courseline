import { act } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { answer, question } from '../test/question';
import { ask, askWhich, discardFirst } from './Question';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const start = async <T,>(asking: () => Promise<T>) => {
  let answered: { with: T } | undefined;
  await act(async () => void asking().then((a) => (answered = { with: a })));
  return () => answered;
};
const press = (key: string) => act(async () => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));
const focused = () => document.activeElement!.textContent;
const box = () => document.querySelector<HTMLElement>('[role="alertdialog"]')!;
const gone = () => ask({ text: 'Delete it?', action: 'Delete' });

afterEach(async () => {
  if (question()) await press('Escape');
  document.body.replaceChildren();
});

it('says yes with the red button only', async () => {
  const given = await start(gone);
  expect(box().getAttribute('aria-describedby')).toBe('question-text');
  expect(given()).toBeUndefined();
  expect([...box().querySelectorAll('button')].find((b) => b.textContent === 'Delete')!.className).toContain('bg-red-600');
  expect(await answer('Delete')).toBe('Delete it?');
  expect(given()).toEqual({ with: true });
  expect(question()).toBeNull();
});

it('takes the focus on Cancel, keeps Tab in it, and gives the focus back', async () => {
  const button = document.body.appendChild(document.createElement('button'));
  button.focus();
  const given = await start(gone);
  expect(focused()).toBe('Cancel');
  const seen = [];
  for (let i = 0; i < 3; i++) {
    await press('Tab');
    seen.push(focused());
  }
  expect(seen).toEqual(['Delete', 'Close', 'Cancel']);
  await press('Escape');
  expect(given()).toEqual({ with: false });
  expect(document.activeElement).toBe(button);
});

it('is a no when pressed outside', async () => {
  const given = await start(gone);
  await act(async () => void box().dispatchEvent(new MouseEvent('mousedown', { bubbles: true })));
  expect(given()).toEqual({ with: false });
});

it('offers more than one way to go on', async () => {
  const given = await start(() => askWhich({ title: 'Delete', text: 'Which?', choices: [{ value: 'one', label: 'This one' }, { value: 'all', label: 'All' }] }));
  await answer('All');
  expect(given()).toEqual({ with: 'all' });
});

it('leaves at once when nothing was typed, and else once told to', async () => {
  const leave = vi.fn();
  discardFirst(false, leave);
  expect(leave).toHaveBeenCalledOnce();
  await act(async () => discardFirst(true, leave));
  await answer('Keep working');
  await act(async () => discardFirst(true, leave));
  expect(leave).toHaveBeenCalledOnce();
  await answer('Discard');
  expect(leave).toHaveBeenCalledTimes(2);
});
