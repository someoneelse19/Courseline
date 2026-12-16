import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CanvasApiError } from '../../api/client';
import { EPortfoliosLink, ProfileField } from './SettingsAccount';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let portfolios: unknown[] | undefined;
vi.mock('../../hooks/useCanvasData', async (original) => ({ ...(await original<object>()), useEPortfolios: () => ({ data: portfolios }) }));
vi.mock('../../context/AuthContext', () => ({ useApi: () => ({}), useAuth: () => ({ baseUrl: 'https://school.test', source: 'token' }) }));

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

describe('ProfileField', () => {
  it('saves the new value', async () => {
    const onSave = vi.fn(async () => {});
    await act(async () => root.render(<ProfileField label="Display name" value="Elena" editable onSave={onSave} />));
    await act(async () => button('Edit')!.click());
    await type('Ele ');
    await act(async () => button('Save')!.click());
    expect(onSave).toHaveBeenCalledWith('Ele');
    expect(host.querySelector('input')).toBeNull();
  });

  it('becomes read-only when Canvas refuses the change', async () => {
    const onSave = vi.fn(async () => Promise.reject(new CanvasApiError('not authorized', 403, 'forbidden')));
    await act(async () => root.render(<ProfileField label="Bio" value="" editable onSave={onSave} />));
    await act(async () => button('Edit')!.click());
    await type('Hello');
    await act(async () => button('Save')!.click());
    expect(button('Edit')).toBeUndefined();
    expect(host.textContent).toContain('Canvas did not allow this change');
  });

  it('shows other failures and keeps the draft', async () => {
    const onSave = vi.fn(async () => Promise.reject(new CanvasApiError('Pronouns are not allowed', 400, 'unknown')));
    await act(async () => root.render(<ProfileField label="Pronouns" value="" editable onSave={onSave} />));
    await act(async () => button('Edit')!.click());
    await type('xe/xem');
    await act(async () => button('Save')!.click());
    expect(host.querySelector('[role=alert]')?.textContent).toBe('Pronouns are not allowed');
    expect(host.querySelector('input')?.value).toBe('xe/xem');
  });

  it('has no Edit button where the school does not allow changes', async () => {
    await act(async () => root.render(<ProfileField label="Full name" value="Elena Ruiz" editable={false} onSave={vi.fn()} />));
    expect(button('Edit')).toBeUndefined();
    expect(host.textContent).toContain('Elena Ruiz');
  });
});

describe('EPortfoliosLink', () => {
  it('links to Canvas\'s ePortfolios only when the student has some', async () => {
    portfolios = [];
    await act(async () => root.render(<EPortfoliosLink />));
    expect(host.querySelector('a')).toBeNull();
    portfolios = [{ id: 1, user_id: 5, name: 'Lab work', workflow_state: 'active' }];
    await act(async () => root.render(<EPortfoliosLink key="again" />));
    expect(host.querySelector('a')?.getAttribute('href')).toBe('https://school.test/dashboard/eportfolios');
    expect(host.textContent).toContain('ePortfolios');
  });
});
