import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MemoryRouter, useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';
import { BackLink } from '../components/ui';
import { TrailProvider } from './TrailContext';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
let go: NavigateFunction;
let where = '';
function Screen() {
  go = useNavigate();
  const { pathname, search } = useLocation();
  where = pathname + search;
  return <BackLink to="/courses/1/assignments">All assignments</BackLink>;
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
});
const render = (at: string) => act(async () => root.render(<MemoryRouter initialEntries={[at]}><TrailProvider><Screen /></TrailProvider></MemoryRouter>));
const link = () => host.querySelector('a')!;

describe('BackLink', () => {
  it('goes back to the screen the student came from, and names it', async () => {
    await render('/calendar?view=week');
    await act(async () => go('/courses/1/assignments/5'));
    expect(link().textContent).toBe('Calendar');
    expect(link().getAttribute('href')).toBe('/calendar?view=week');
    await act(async () => link().click());
    expect(where).toBe('/calendar?view=week');
    // A step back, not one more forward: the assignment is still ahead.
    await act(async () => go(1));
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
});
