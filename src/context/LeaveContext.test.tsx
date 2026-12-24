import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExternalLabel } from '../components/ui';
import { LeaveProvider, outsideHost, useLeave } from './LeaveContext';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('./AuthContext', () => ({ useAuth: () => ({ baseUrl: 'https://school.test' }) }));

let leaveApi: ReturnType<typeof useLeave>;
function Grab() {
  leaveApi = useLeave();
  return null;
}

async function mount() {
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  await act(async () =>
    root.render(
      <LeaveProvider>
        <Grab />
        <a id="ext" href="https://example.com/a" target="_blank" rel="noreferrer">a site</a>
        <a id="canvas" href="https://school.test/courses/1" target="_blank" rel="noreferrer">course</a>
        <a id="inside" href="/courses/1/assignments/2">in the app</a>
        <a id="labelled" href="https://school.test/courses/1" target="_blank" rel="noreferrer"><ExternalLabel>Open in Canvas</ExternalLabel></a>
        <a id="ok" data-leave-ok href="https://example.com/b">ok</a>
        <a id="download" href="https://files.test/x.pdf" download="x.pdf">Download</a>
        <div contentEditable suppressContentEditableWarning><a id="editing" href="https://example.com/c">being written</a></div>
      </LeaveProvider>,
    ),
  );
  return { el, unmount: () => act(() => root.unmount()) };
}

/** Clicks a link the way a browser would; true when nothing stopped it (it would have navigated). */
async function click(id: string, init: MouseEventInit = {}): Promise<boolean> {
  let went = false;
  await act(async () => {
    went = document.getElementById(id)!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init }));
  });
  return went;
}

const dialog = () => document.querySelector('[role="alertdialog"]');
const button = (label: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === label)!;

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('LeaveProvider', () => {
  it('asks before a link to another site, and opens it in a new tab on Continue', async () => {
    const win = vi.spyOn(window, 'open').mockReturnValue(null);
    const m = await mount();
    expect(await click('ext')).toBe(false);
    expect(dialog()?.textContent).toContain('example.com');
    expect(win).not.toHaveBeenCalled();
    await act(async () => button('Continue').click());
    expect(win).toHaveBeenCalledWith('https://example.com/a', '_blank', 'noopener,noreferrer');
    expect(dialog()).toBeNull();
    await m.unmount();
  });

  it('names Canvas when the link goes there, and Stay opens nothing', async () => {
    const win = vi.spyOn(window, 'open').mockReturnValue(null);
    const m = await mount();
    await click('canvas');
    expect(dialog()?.textContent).toContain('opens Canvas in a new tab');
    await act(async () => button('Stay').click());
    expect(dialog()).toBeNull();
    expect(win).not.toHaveBeenCalled();
    await m.unmount();
  });

  it('opens nothing and is gone when the student goes back', async () => {
    const win = vi.spyOn(window, 'open').mockReturnValue(null);
    const m = await mount();
    await click('ext');
    expect(dialog()).not.toBeNull();
    await act(async () => void window.dispatchEvent(new PopStateEvent('popstate')));
    expect(dialog()).toBeNull();
    expect(win).not.toHaveBeenCalled();
    await m.unmount();
  });

  it('lets through links in the app, links that say they leave, downloads and links in the editor', async () => {
    const m = await mount();
    for (const id of ['inside', 'labelled', 'ok', 'download', 'editing']) {
      expect(await click(id), id).toBe(true);
      expect(dialog(), id).toBeNull();
    }
    await m.unmount();
  });

  it('asks on a middle click too', async () => {
    const m = await mount();
    let went = true;
    await act(async () => {
      went = document.getElementById('ext')!.dispatchEvent(new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 }));
    });
    expect(went).toBe(false);
    expect(dialog()).not.toBeNull();
    await m.unmount();
  });

  it('remembers “Don’t ask again” per site, and forgets it again', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    const m = await mount();
    await click('ext');
    await act(async () => (dialog()!.querySelector('input[type="checkbox"]') as HTMLInputElement).click());
    await act(async () => button('Continue').click());
    expect(JSON.parse(localStorage.getItem('courseline.trusted-sites')!)).toEqual(['example.com']);
    expect(leaveApi.trusted).toEqual(['example.com']);

    expect(await click('ext')).toBe(true); // that site: no more asking
    expect(dialog()).toBeNull();
    await click('canvas'); // another site still asks
    expect(dialog()).not.toBeNull();
    await act(async () => button('Stay').click());

    await act(async () => leaveApi.forget('example.com'));
    expect(localStorage.getItem('courseline.trusted-sites')).toBeNull();
    expect(await click('ext')).toBe(false);
    await m.unmount();
  });

  it('asks from code with leave(), unless the address stays in the app', async () => {
    const m = await mount();
    const opened = vi.fn();
    await act(async () => leaveApi.leave('/courses/1', opened));
    expect(opened).toHaveBeenCalledTimes(1);
    await act(async () => leaveApi.leave('https://school.test/courses/1/quizzes/3', opened));
    expect(opened).toHaveBeenCalledTimes(1);
    await act(async () => button('Continue').click());
    expect(opened).toHaveBeenCalledTimes(2);
    await m.unmount();
  });
});

describe('outsideHost', () => {
  it('is the site of a web address outside the app, and null otherwise', () => {
    const origin = 'http://localhost:5173';
    expect(outsideHost('https://School.test/x', origin)).toBe('school.test');
    expect(outsideHost('/courses/1', origin)).toBeNull();
    expect(outsideHost('mailto:a@b.test', origin)).toBeNull();
    expect(outsideHost('javascript:alert(1)', origin)).toBeNull();
  });
});
