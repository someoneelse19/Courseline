import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, expect, it } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import { FileViewerProvider } from '../context/FileViewerContext';
import { HtmlContent } from './HtmlContent';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const before = Element.prototype.scrollIntoView;
afterEach(() => {
  Element.prototype.scrollIntoView = before;
});

it('scrolls to a "#" link\'s part of the text without a step in the history', async () => {
  const seen: string[] = [];
  Element.prototype.scrollIntoView = function (this: Element) {
    seen.push(this.id || this.getAttribute('name') || '');
  };
  let where = '';
  const Where = () => ((where = useLocation().hash), null);
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const html = '<p><a href="#refs">1</a><a href="#50%">2</a><a href="#se%C3%B1al">3</a></p><h2 id="refs">References</h2><h2 id="50%">Half</h2><h2 id="se\u00f1al">Sign</h2>';
  await act(async () => root.render(<MemoryRouter><AuthProvider><FileViewerProvider><Where /><HtmlContent html={html} /></FileViewerProvider></AuthProvider></MemoryRouter>));
  const steps = history.length;
  for (const a of host.querySelectorAll('a')) {
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    await act(async () => void a.dispatchEvent(click));
    expect(click.defaultPrevented).toBe(true);
  }
  expect(seen).toEqual(['refs', '50%', 'se\u00f1al']);
  expect(where).toBe('');
  expect(history.length).toBe(steps);
  act(() => root.unmount());
  host.remove();
});
