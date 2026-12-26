import { act } from 'react';
import { ask } from '../components/Question';
import { question } from '../test/question';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserRouter, useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';
import { BackLink, BackRow } from '../components/ui';
import { TrailProvider, useKept, useLeaveTo, useUp } from './TrailContext';

// With the browser's own history (BrowserRouter), as in the app: going back waits for the browser to say it moved.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
let go: NavigateFunction;
let leave: (path: string) => void;
let choose: (tab: string) => void;
let where = '';
let tab = '';
function Screen() {
  go = useNavigate();
  leave = useLeaveTo();
  const { pathname, search } = useLocation();
  where = pathname + search;
  const up = useUp('/files');
  return (
    <>
      <BackLink to="/courses/1/assignments">All assignments</BackLink>
      <a href="/files" id="up" onClick={up}>
        Up
      </a>
      <Tabs key={pathname} />
    </>
  );
}
function Tabs() {
  [tab, choose] = useKept('tab', 'first');
  return null;
}
beforeEach(() => {
  sessionStorage.clear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  history.replaceState(null, '', '/');
});
const render = (at: string, screen = <Screen />) => {
  history.replaceState(null, '', at);
  return act(async () =>
    root.render(
      <BrowserRouter>
        <TrailProvider>
          {screen}
        </TrailProvider>
      </BrowserRouter>,
    ),
  );
};
const link = () => host.querySelector('a')!;
/** Does something, and waits for the browser to have moved (it goes back a moment later). */
const moving = (run: () => void) =>
  act(async () => {
    run();
    await new Promise((r) => setTimeout(r, 30));
  });

describe('BackLink', () => {
  it('goes back to the screen the student came from, and names it', async () => {
    await render('/calendar?view=week');
    await act(async () => go('/courses/1/assignments/5'));
    expect(link().textContent).toBe('Calendar');
    expect(link().getAttribute('href')).toBe('/calendar?view=week');
    await moving(() => link().click());
    expect(where).toBe('/calendar?view=week');
    // A step back, not one more forward: the assignment is still ahead.
    await moving(() => go(1));
    expect(where).toBe('/courses/1/assignments/5');
  });

  it('keeps its own label when that is where the student came from, and its own address when opened directly', async () => {
    await render('/courses/1/assignments/5');
    expect(link().textContent).toBe('All assignments');
    expect(link().getAttribute('href')).toBe('/courses/1/assignments');
    await act(async () => link().click());
    expect(where).toBe('/courses/1/assignments');
    await act(async () => go('/courses/1/assignments/6'));
    expect(link().textContent).toBe('All assignments');
  });

  it('leaves the student on what they opened next, when the browser did not go back', async () => {
    await render('/calendar');
    await act(async () => go('/courses/1/assignments/5'));
    const stuck = vi.spyOn(history, 'go').mockImplementation(() => {});
    await act(async () => link().click());
    await act(async () => go('/messages'));
    await act(() => new Promise((r) => setTimeout(r, 450)));
    stuck.mockRestore();
    expect(where).toBe('/messages');
  });

  it('passes over steps within the same screen', async () => {
    await render('/courses/1/grades');
    await act(async () => go('/courses/1/assignments/5'));
    await act(async () => go('/courses/1/assignments/5#references'));
    expect(link().textContent).toBe('Grades');
    await moving(() => link().click());
    expect(where).toBe('/courses/1/grades');
  });
});

describe('BackRow', () => {
  function Titled() {
    go = useNavigate();
    where = useLocation().pathname;
    return (
      <BackRow to="/groups" label="Groups">
        <h2>Lab team</h2>
      </BackRow>
    );
  }
  it('goes where a BackLink goes, and says so, beside the title', async () => {
    await render('/calendar', <Titled />);
    await act(async () => go('/groups/4'));
    expect([link().textContent, link().parentElement!.querySelector('h2')!.textContent]).toEqual(['Calendar', 'Lab team']);
    await moving(() => link().click());
    expect(where).toBe('/calendar');
  });
});

describe('a question', () => {
  const asking = async () => {
    const given: boolean[] = [];
    await act(async () => void ask({ text: 'Delete it?', action: 'Delete' }).then((yes) => given.push(yes)));
    expect(question()).toBe('Delete it?');
    return given;
  };

  it('is a no when the student goes back, and gone from the screen before', async () => {
    await render('/courses/1/discussions');
    await act(async () => go('/courses/1/discussions/5'));
    const given = await asking();
    await moving(() => history.back());
    expect(where).toBe('/courses/1/discussions');
    expect(question()).toBeNull();
    expect(given).toEqual([false]);
  });

  it('is a no at any other change of address, and when the app goes (signing out)', async () => {
    await render('/courses/1/discussions/5');
    let given = await asking();
    await act(async () => go('/calendar'));
    expect(question()).toBeNull();
    expect(given).toEqual([false]);
    given = await asking();
    await act(async () => root.render(null));
    expect(question()).toBeNull();
    expect(given).toEqual([false]);
  });
});

describe('useLeaveTo', () => {
  it('goes back to the list the student came from, leaving no second one behind', async () => {
    await render('/calendar');
    await act(async () => go('/messages'));
    await act(async () => go('/messages/7'));
    await moving(() => leave('/messages'));
    expect(where).toBe('/messages');
    expect(link().textContent).toBe('Calendar');
  });

  it('opens the list in place of the screen left when they came from elsewhere', async () => {
    await render('/calendar');
    await act(async () => go('/messages/7'));
    await moving(() => leave('/messages'));
    expect(where).toBe('/messages');
    expect(link().textContent).toBe('Calendar');
  });
});

describe('useUp', () => {
  it('steps back when the student came from there', async () => {
    await render('/calendar');
    await act(async () => go('/files'));
    await act(async () => go('/files/2'));
    await moving(() => host.querySelector<HTMLElement>('#up')!.click());
    expect(where).toBe('/files');
    expect(link().textContent).toBe('Calendar');
  });
});

describe('useKept', () => {
  it('finds a screen as it was when going back, and starts anew when arriving again', async () => {
    await render('/courses');
    await act(async () => choose('second'));
    await act(async () => go('/calendar'));
    expect(tab).toBe('first');
    await moving(() => go(-1));
    expect(tab).toBe('second');
    await act(async () => go('/calendar'));
    await act(async () => go('/courses'));
    expect(tab).toBe('first');
  });
});
