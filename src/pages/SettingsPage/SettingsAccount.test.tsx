import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CanvasApiError } from '../../api/client';
import { answer, question } from '../../test/question';
import { AccountCards, ProfileField } from './SettingsAccount';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../../context/AuthContext', () => ({ useApi: () => ({}), useAuth: () => ({ baseUrl: 'https://school.test', source: 'token' }) }));
const account = { data: undefined, error: undefined as Error | undefined, refetch: () => {} };
vi.mock('../../hooks/useCanvasData', () => ({ useCanvasAccount: () => account }));
vi.mock('../../context/DataContext', () => ({ useQueryStore: () => ({}) }));
// The tab's other cards.
vi.mock('./ContactsCard', () => ({ ContactsCard: () => null }));
vi.mock('./RegionCard', () => ({ RegionCard: () => null }));
vi.mock('./InboxCard', () => ({ InboxCard: () => null }));
vi.mock('./TokensCard', () => ({ TokensCard: () => null }));
vi.mock('./SettingsHistory', () => ({ RecentHistory: () => null }));
vi.mock('./CanvasLinks', () => ({ CanvasLinks: () => null }));

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === label);
const type = async (value: string) => {
  const input = host.querySelector('input')!;
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('the Canvas profile', () => {
  it('has its card and title while it loads, and when it cannot be loaded', async () => {
    const card = () => [host.querySelector('section h2')?.textContent, !!host.querySelector('section [role=status]'), !!button('Try again')];
    await act(async () => root.render(<AccountCards />));
    expect(card()).toEqual(['Canvas profile', true, false]);
    account.error = new Error('No');
    await act(async () => root.render(<AccountCards />));
    expect(card()).toEqual(['Canvas profile', false, true]);
  });
});

describe('ProfileField', () => {
  it('saves the new value', async () => {
    const onSave = vi.fn(async () => {});
    await act(async () => root.render(<ProfileField name="x" label="Display name" value="Elena" editable onSave={onSave} />));
    await act(async () => button('Edit')!.click());
    await type('Ele ');
    await act(async () => button('Save')!.click());
    expect(onSave).toHaveBeenCalledWith('Ele');
    expect(host.querySelector('input')).toBeNull();
  });

  it('asks before a changed value is thrown away', async () => {
    await act(async () => root.render(<ProfileField name="x" label="Display name" value="Elena" editable onSave={vi.fn()} />));
    await act(async () => button('Edit')!.click());
    await act(async () => button('Cancel')!.click());
    expect([question(), host.querySelector('input')]).toEqual([null, null]);
    await act(async () => button('Edit')!.click());
    await type('Ele');
    await act(async () => button('Cancel')!.click());
    expect(await answer('Discard')).toBe('Discard what you typed?');
    expect(host.querySelector('input')).toBeNull();
    expect(host.textContent).toContain('Elena');
  });

  it('becomes read-only when Canvas refuses the change', async () => {
    const onSave = vi.fn(async () => Promise.reject(new CanvasApiError('not authorized', 403, 'forbidden')));
    await act(async () => root.render(<ProfileField name="x" label="Bio" value="" editable onSave={onSave} />));
    await act(async () => button('Edit')!.click());
    await type('Hello');
    await act(async () => button('Save')!.click());
    expect(button('Edit')).toBeUndefined();
    expect(host.textContent).toContain('Canvas did not allow this change');
  });

  it('shows other failures and keeps the draft', async () => {
    const onSave = vi.fn(async () => Promise.reject(new CanvasApiError('Pronouns are not allowed', 400, 'unknown')));
    await act(async () => root.render(<ProfileField name="x" label="Pronouns" value="" editable onSave={onSave} />));
    await act(async () => button('Edit')!.click());
    await type('xe/xem');
    await act(async () => button('Save')!.click());
    expect(host.querySelector('[role=alert]')?.textContent).toBe('Pronouns are not allowed');
    expect(host.querySelector('input')?.value).toBe('xe/xem');
  });

  it('has no Edit button where the school does not allow changes', async () => {
    await act(async () => root.render(<ProfileField name="x" label="Full name" value="Elena Ruiz" editable={false} onSave={vi.fn()} />));
    expect(button('Edit')).toBeUndefined();
    expect(host.textContent).toContain('Elena Ruiz');
  });
});

