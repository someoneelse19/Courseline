import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { withMore } from '../api/cutList';
import { CutNote } from './CutNote';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: ReturnType<typeof createRoot> | null = null;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
});
const show = (node: React.ReactNode) => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(node));
};

describe('CutNote', () => {
  it('says nothing under a whole list', () => {
    show(<CutNote list={[1, 2, 3]} canvasUrl="https://school.test/courses/1/files" />);
    expect(host.innerHTML).toBe('');
  });

  it('says a cut list is not all shown, with a link to Canvas', () => {
    show(<CutNote list={withMore([1, 2, 3], true)} canvasUrl="https://school.test/courses/1/files" />);
    expect(host.querySelector('[role=note]')?.textContent).toContain('longer than Courseline can load');
    const link = host.querySelector('a')!;
    expect(link.getAttribute('href')).toBe('https://school.test/courses/1/files');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });
});
