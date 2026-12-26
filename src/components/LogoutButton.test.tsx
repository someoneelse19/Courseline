import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { draftKeys, draftOwner, saveDraft } from '../lib/editorHtml';
import { forgetUnsent, unsentOf } from '../lib/unsent';
import { stubPhone } from '../test/phoneScreen';
import { answer, question } from '../test/question';
import { LogoutButton } from './LogoutButton';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const logout = vi.fn();
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ logout, baseUrl: 'https://school.test', user: { id: 5 } }) }));
const me = draftOwner('https://school.test', 5);

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  localStorage.clear();
  forgetUnsent(null);
  logout.mockReset();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const render = () => act(async () => root.render(<LogoutButton className="" />));
const click = (label: string) => act(async () => [...document.querySelectorAll('button')].find((b) => b.textContent === label)!.click());

describe('LogoutButton', () => {
  it('logs out at once when there are no drafts', async () => {
    await render();
    await click('Log out');
    expect(logout).toHaveBeenCalledOnce();
    expect(document.querySelector('[role=dialog]')).toBeNull();
  });

  it('with unsent drafts, asks first, and can delete them on the way out', async () => {
    saveDraft(me, 1, 2, '<p>half an essay</p>');
    await render();
    await click('Log out');
    expect(logout).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('You have 1 unsent draft saved in this browser.');
    await click('Delete them and log out');
    expect(draftKeys(me)).toEqual([]);
    expect(logout).toHaveBeenCalledOnce();
  });

  it('with something typed and not sent, asks with the shared question', async () => {
    unsentOf(me).set('unsaved comment 1', { value: { text: 'Hello' } });
    unsentOf(draftOwner('https://school.test', 6)).set('unsaved comment 1', { value: { text: 'Another student’s' } });
    await render();
    await click('Log out');
    expect(logout).not.toHaveBeenCalled();
    expect(document.querySelector('[role=alertdialog]')!.textContent).toContain('You typed something that was not sent. Logging out deletes it.');
    await click('Keep working');
    expect(logout).not.toHaveBeenCalled();
    await click('Log out');
    await act(async () => [...document.querySelectorAll<HTMLButtonElement>('[role=alertdialog] button')].find((b) => b.textContent === 'Log out')!.click());
    expect(logout).toHaveBeenCalledOnce();
  });

  it('with drafts too, says both in one question; nothing for another student’s', async () => {
    unsentOf(draftOwner('https://school.test', 6)).set('unsaved comment 1', { value: { text: 'x' } });
    saveDraft(me, 1, 2, '<p>a</p>');
    await render();
    await click('Log out');
    expect(document.body.textContent).not.toContain('Logging out deletes it.');
    await click('Cancel');
    unsentOf(me).set('unsaved comment 1', { value: { text: 'x' } });
    await click('Log out');
    expect(document.body.textContent).toContain('You have 1 unsent draft');
    expect(document.body.textContent).toContain('Logging out deletes it.');
  });

  it('can keep them, or cancel', async () => {
    saveDraft(me, 1, 2, '<p>a</p>');
    saveDraft(me, 1, 3, '<p>b</p>');
    await render();
    await click('Log out');
    expect(document.body.textContent).toContain('You have 2 unsent drafts saved in this browser.');
    await click('Cancel');
    expect(logout).not.toHaveBeenCalled();
    await click('Log out');
    await click('Keep them and log out');
    expect(draftKeys(me)).toHaveLength(2);
    expect(logout).toHaveBeenCalledOnce();
  });

  it('on a phone always asks, and once, whatever there is to lose', async () => {
    stubPhone();
    await render();
    await click('Log out');
    expect(await answer('Cancel')).toContain('Log out of Courseline?');
    expect(logout).not.toHaveBeenCalled();

    unsentOf(me).set('unsaved comment 1', { value: { text: 'Hello' } });
    await click('Log out');
    expect(await answer('Keep working')).toContain('Log out of Courseline? You typed something that was not sent. Logging out deletes it.');

    saveDraft(me, 1, 2, '<p>a</p>');
    await click('Log out');
    expect(document.querySelectorAll('[role=dialog], [role=alertdialog]')).toHaveLength(1);
    await click('Cancel');

    localStorage.clear();
    forgetUnsent(null);
    await click('Log out');
    await answer('Log out');
    expect(question()).toBeNull();
    expect(logout).toHaveBeenCalledOnce();
  });

  it('stops asking when the student goes back', async () => {
    saveDraft(me, 1, 2, '<p>a</p>');
    await render();
    await click('Log out');
    expect(document.querySelector('[role=dialog]')).not.toBeNull();
    await act(async () => void window.dispatchEvent(new PopStateEvent('popstate')));
    expect(document.querySelector('[role=dialog]')).toBeNull();
    expect(logout).not.toHaveBeenCalled();
  });
});
