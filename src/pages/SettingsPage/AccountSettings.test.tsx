import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCanvasApi } from '../../api/canvas';
import { DataProvider } from '../../context/DataContext';
import { installFetch, json, type Call } from '../../test/fakeFetch';
import { ContactsCard } from './ContactsCard';
import { InboxCard } from './InboxCard';
import { RegionCard } from './RegionCard';
import { TokensCard } from './TokensCard';
import { choose, dropdown, optionsOf } from '../../test/select';
import { answer, question } from '../../test/question';

// The cards that change the student's Canvas account, over the real requests and a fake Canvas.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const api = createCanvasApi({ baseUrl: 'https://school.test', token: '1234~abcdefgh' } as Parameters<typeof createCanvasApi>[0]);
const logout = vi.fn();
vi.mock('../../context/AuthContext', () => ({ useApi: () => api, useAuth: () => ({ baseUrl: 'https://school.test', source: 'token', tokenHint: '1234~abcde', logout }) }));

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
let calls: Call[];
let refuse = false;
let inboxOn = true;
let contacts: object[];
const method = (c: Call) => c.init?.method ?? 'GET';
const body = (c: Call) => JSON.parse(String(c.init?.body ?? '{}'));
const writes = () => calls.filter((c) => method(c) !== 'GET').map((c) => [method(c), c.url.pathname.replace(/^.*\/api\/v1/, ''), body(c)]);

beforeEach(() => {
  refuse = false;
  inboxOn = true;
  logout.mockReset();
  contacts = [
    { id: 1, type: 'email', address: 'sam@school.test', workflow_state: 'active' },
    { id: 2, type: 'push', address: 'x', workflow_state: 'active' },
  ];
  ({ calls } = installFetch((c) => {
    const p = c.url.pathname.replace(/^.*(?=\/api\/)/, '');
    if (refuse && method(c) !== 'GET') return json({ status: 'unauthorized' }, { status: 403 });
    if (p === '/api/v1/users/self/profile') return json({ id: 42, time_zone: 'America/Denver' });
    if (p === '/api/v1/users/self') return json({ id: 42, locale: null, effective_locale: 'es' });
    if (p === '/api/v1/users/self/communication_channels' && method(c) === 'POST') {
      contacts.push({ id: 3, workflow_state: 'unconfirmed', ...body(c).communication_channel });
      return json(contacts.at(-1));
    }
    if (p === '/api/v1/users/self/communication_channels') return json(contacts);
    if (p.startsWith('/api/v1/users/self/communication_channels/')) return json({});
    if (p === '/api/v1/users/self/user_generated_tokens')
      return json([
        { id: 10, purpose: 'Courseline', visible_token: 'abcde...', expires_at: '2030-01-10T00:00:00Z', last_used_at: null },
        { id: 11, purpose: 'Old script', visible_token: 'qqqqq...', expires_at: null, last_used_at: null },
      ]);
    if (p.startsWith('/api/v1/users/self/tokens/')) return json({});
    if (p === '/api/graphql') {
      if (!inboxOn) return json({ data: null, errors: [{ message: 'inbox settings feature is disabled' }] });
      const { query, variables } = body(c);
      if (query.startsWith('mutation')) return json({ data: { updateMyInboxSettings: { myInboxSettings: variables.input, errors: null } } });
      return json({ data: { myInboxSettings: null } });
    }
    return undefined;
  }));
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
const settle = () => act(() => new Promise((r) => setTimeout(r, 20)));
const show = async (card: ReactNode) => {
  await act(async () => root.render(<DataProvider>{card}</DataProvider>));
  await settle();
};
const click = async (text: string, n = 0) => {
  await act(async () => [...host.querySelectorAll('button')].filter((b) => b.textContent === text)[n].click());
  await settle();
};
const set = (el: HTMLInputElement | HTMLTextAreaElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });

describe('RegionCard', () => {
  it('shows and saves the Canvas time zone and language', async () => {
    await show(<RegionCard />);
    const [zone, locale] = [dropdown('Time zone')!, dropdown('Language')!];
    expect(zone.textContent).toBe('America/Denver');
    expect(locale.textContent).toContain('The school’s');
    await choose(zone, 'Europe/Madrid');
    await choose(locale, (await optionsOf(locale)).find((l) => l?.includes('Brasil'))!);
    expect(writes()).toEqual([
      ['PUT', '/users/self', { user: { time_zone: 'Europe/Madrid' } }],
      ['PUT', '/users/self', { user: { locale: 'pt-BR' } }],
    ]);
  });
  it('goes back to the old one when the school refuses', async () => {
    refuse = true;
    await show(<RegionCard />);
    await choose(dropdown('Time zone')!, 'Europe/Madrid');
    await settle();
    expect(dropdown('Time zone')!.textContent).toBe('America/Denver');
    expect(host.querySelector('[role=alert]')!.textContent).toContain('did not allow this change');
  });
});

describe('ContactsCard', () => {
  it('lists addresses but not devices, adds a phone as + and digits, and says it is not confirmed', async () => {
    await show(<ContactsCard />);
    expect(host.querySelectorAll('li')).toHaveLength(1);
    await click('Add a phone');
    await set(host.querySelector('input')!, '+34 600-000-000');
    await click('Add');
    expect(writes()).toEqual([['POST', '/users/self/communication_channels', { communication_channel: { type: 'sms', address: '+34600000000' } }]]);
    expect(host.textContent).toContain('Not confirmed');
  });
  it('asks before an address typed is thrown away', async () => {
    await show(<ContactsCard />);
    await click('Add an email');
    await click('Cancel');
    expect([question(), host.querySelector('form')]).toEqual([null, null]);
    await click('Add an email');
    await set(host.querySelector('input')!, 'sam@home.test');
    await click('Cancel');
    expect(await answer('Discard')).toBe('Discard what you typed?');
    expect(host.querySelector('form')).toBeNull();
  });
  it('removes one only after asking', async () => {
    await show(<ContactsCard />);
    await click('Remove');
    expect(writes()).toEqual([]);
    await answer('Remove');
    expect(writes()).toEqual([['DELETE', '/users/self/communication_channels/1', {}]]);
  });
});

describe('TokensCard', () => {
  it('marks the one Courseline uses, and signs out once that one is deleted', async () => {
    await show(<TokensCard />);
    expect(host.querySelectorAll('li')[0].textContent).toContain('Courseline uses this one');
    expect(host.querySelectorAll('li')[1].textContent).toContain('Never expires');
    await click('Delete');
    expect(writes()).toEqual([]);
    expect(await answer('Delete token')).toContain('deleting it signs you out');
    expect(writes()).toEqual([['DELETE', '/users/self/tokens/10', {}]]);
    expect(logout).toHaveBeenCalledTimes(1);
  });
  it('deletes another without signing out', async () => {
    await show(<TokensCard />);
    await click('Delete', 1);
    await answer('Delete token');
    expect(writes()).toEqual([['DELETE', '/users/self/tokens/11', {}]]);
    expect(logout).not.toHaveBeenCalled();
  });
});

describe('InboxCard', () => {
  it('saves a signature', async () => {
    await show(<InboxCard />);
    await act(async () => host.querySelector<HTMLInputElement>('input[type=checkbox]')!.click());
    expect(host.textContent).toContain('Write the signature first.');
    await set(host.querySelector('textarea')!, 'Sam, group B');
    await click('Save');
    expect(host.textContent).toContain('Saved in Canvas.');
    expect(writes().at(-1)![2].variables.input).toMatchObject({ useSignature: true, signature: 'Sam, group B', useOutOfOffice: false });
  });
  it('says so where the school has it off', async () => {
    inboxOn = false;
    await show(<InboxCard />);
    expect(host.textContent).toContain('Your school has not turned these on');
  });
});
