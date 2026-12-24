// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubPhone } from '../test/phoneScreen';
import { choose, dropdown } from '../test/select';
import { Popover } from './Calendar/Popover';
import { findTyped, Select, type SelectOption } from './Select';
import { Sheet } from './Sheet';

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
  vi.restoreAllMocks();
});

const FRUIT = [
  { value: 'apple', label: 'Apple' },
  { value: 'pear', label: 'Pear', disabled: true },
  { value: 'plum', label: 'Plum' },
  { value: 'peach', label: 'Peach' },
];
const onChange = vi.fn();
function Fruit({ options = FRUIT }: { options?: SelectOption<string>[] }) {
  const [value, setValue] = useState('apple');
  return <Select label="Fruit" value={value} options={options} onChange={(v) => (onChange(v), setValue(v))} />;
}
beforeEach(() => onChange.mockReset());
const show = (el: JSX.Element) => act(async () => root.render(el));
const list = () => document.querySelector<HTMLElement>('[role="listbox"]');
const active = () => document.getElementById(list()!.getAttribute('aria-activedescendant')!)?.textContent;
const press = (key: string) => act(async () => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));

describe('Select', () => {
  it('opens from the keyboard on the chosen option, moves past a disabled one, picks, and gives the focus back', async () => {
    await show(<Fruit />);
    const button = dropdown('Fruit')!;
    expect([button.textContent, button.getAttribute('aria-expanded'), list()]).toEqual(['Apple', 'false', null]);
    button.focus();
    await press('ArrowDown');
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(button.getAttribute('aria-controls')).toBe(list()!.id);
    expect(document.activeElement).toBe(list());
    expect(active()).toBe('Apple');
    expect(document.querySelector('[aria-selected="true"]')!.textContent).toBe('Apple');
    await press('ArrowDown');
    expect(active()).toBe('Plum');
    await press('End');
    expect(active()).toBe('Peach');
    await press('ArrowDown'); // the end: stays
    expect(active()).toBe('Peach');
    await press('Home');
    expect(active()).toBe('Apple');
    await press('PageDown');
    await press('Enter');
    expect(onChange).toHaveBeenCalledExactlyOnceWith('peach');
    expect(list()).toBeNull();
    expect(document.activeElement).toBe(button);
    expect(button.textContent).toBe('Peach');
  });

  it('goes to what is typed, and closes without a change on Escape, Tab and a click outside', async () => {
    await show(<Fruit />);
    const button = dropdown('Fruit')!;
    button.focus();
    await press('p');
    expect(active()).toBe('Plum');
    await press('e');
    expect(active()).toBe('Peach');
    await press('Escape');
    expect([list(), document.activeElement]).toEqual([null, button]);
    await press('ArrowUp');
    await press('Tab');
    expect([list(), document.activeElement]).toEqual([null, button]);
    await act(async () => button.click());
    await act(async () => list()!.parentElement!.parentElement!.click());
    expect([list(), document.activeElement]).toEqual([null, button]);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('does not pick a disabled option, nor report the one already chosen', async () => {
    await show(<Fruit />);
    await choose(dropdown('Fruit')!, 'Pear');
    expect(list()).not.toBeNull();
    await act(async () => dropdown('Fruit')!.click());
    await choose(dropdown('Fruit')!, 'Apple');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('in a dialog: a press in the list or its Escape does not close the dialog, and a pick counts as typed', async () => {
    const onClose = vi.fn();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await show(<Popover at={new DOMRect()} label="New event" onClose={onClose}><form><Fruit /></form></Popover>);
    const button = dropdown('Fruit')!;
    await act(async () => button.click());
    expect(list()!.closest('[role="dialog"]')).not.toBeNull();
    await act(async () => void document.querySelector('[role="option"]')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })));
    await press('Escape');
    expect(list()).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
    await choose(button, 'Plum');
    await press('Escape');
    expect(confirm).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('Select on a phone', () => {
  beforeEach(() => void stubPhone());

  it('opens a sheet named after it, over the one it is in, and Escape closes only its own', async () => {
    const onClose = vi.fn();
    await show(<Sheet title="New event" onClose={onClose}><form><Fruit /></form></Sheet>);
    const button = dropdown('Fruit')!;
    await act(async () => button.click());
    const sheet = list()!.closest('[role="dialog"]')!;
    expect(sheet.getAttribute('aria-label')).toBe('Fruit');
    expect(sheet.querySelector('input')).toBeNull(); // short: nothing to search
    expect(document.activeElement).toBe(list());
    await press('Escape');
    expect([list(), document.activeElement]).toEqual([null, button]);
    expect(onClose).not.toHaveBeenCalled();
    await choose(button, 'Plum');
    expect(onChange).toHaveBeenCalledWith('plum');
    expect(document.activeElement).toBe(button);
  });

  it('titles the sheet with `title`, and the button says the chosen option\'s `short`', async () => {
    await show(<Select label="How often to send Grading to ana@school.test" title="Grading" value="d" options={[{ value: 'd', label: 'Daily summary, at six', short: 'Daily' }]} onChange={onChange} />);
    const button = dropdown('How often to send Grading to ana@school.test')!;
    expect(button.textContent).toBe('Daily');
    await act(async () => button.click());
    expect(list()!.closest('[role="dialog"]')!.getAttribute('aria-label')).toBe('Grading');
    expect(document.querySelector('[role="option"]')!.textContent).toBe('Daily summary, at six');
  });

  it('searches a long list, whatever the accents', async () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ value: `c${i}`, label: i === 17 ? 'Bogotá' : `City ${i}` }));
    await show(<Fruit options={many} />);
    await act(async () => dropdown('Fruit')!.click());
    const search = document.querySelector<HTMLInputElement>('input[type="search"]')!;
    const type = (text: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, text);
        search.dispatchEvent(new Event('input', { bubbles: true }));
      });
    await type('zzz');
    expect(document.body.textContent).toContain('Nothing matches “zzz”.');
    await type('bogota');
    const found = [...document.querySelectorAll<HTMLElement>('[role="option"]')];
    expect(found.map((o) => o.textContent)).toEqual(['Bogotá']);
    await act(async () => found[0].click());
    expect(onChange).toHaveBeenCalledWith('c17');
  });
});

describe('findTyped', () => {
  const zones = ['America/New York', 'Europe/Madrid', 'Europe/Malta', 'UTC'].map((label) => ({ label }));
  it('goes round with the same letter, and finds a word inside', () => {
    expect([findTyped(zones, 'e', 0), findTyped(zones, 'e', 1), findTyped(zones, 'e', 2)]).toEqual([1, 2, 1]);
    expect([findTyped(zones, 'mal', 0), findTyped(zones, 'york', 3), findTyped(zones, 'x', 0)]).toEqual([2, 0, -1]);
  });
});
