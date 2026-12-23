import { act, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FileViewerProvider, useFileViewer } from '../context/FileViewerContext';
import { useFilePage } from '../context/FilePageContext';
import { pinchedZoom, usePinchZoom } from './FileViewer/usePinchZoom';
import { ZoomControls } from './FileViewer/ViewerToolbar';
import { PullDown } from './PullDown';
import { moreAt } from './TabBar';

// What a phone does its own way: fading tabs, the search field pulled down, pinching a document, a file as a screen.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ source: 'token', baseUrl: 'https://school.test' }) }));
vi.mock('./FileViewerModal', () => ({ FileViewerModal: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <p>modal</p> : null) }));

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width'), addEventListener: () => {}, removeEventListener: () => {} }));
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe('moreAt()', () => {
  it('says which ends of the tabs go past the edge', () => {
    expect(moreAt({ scrollLeft: 0, clientWidth: 300, scrollWidth: 300 })).toEqual({ left: false, right: false });
    expect(moreAt({ scrollLeft: 0, clientWidth: 300, scrollWidth: 500 })).toEqual({ left: false, right: true });
    expect(moreAt({ scrollLeft: 100, clientWidth: 300, scrollWidth: 500 })).toEqual({ left: true, right: true });
    expect(moreAt({ scrollLeft: 200, clientWidth: 300, scrollWidth: 500 })).toEqual({ left: true, right: false });
  });
});

describe('pinchedZoom()', () => {
  it('follows the fingers, not below the page’s width', () => {
    expect(pinchedZoom(1, 2, 1)).toBe(2);
    expect(pinchedZoom(2, 0.2, 1)).toBe(1);
  });
});

describe('usePinchZoom()', () => {
  it('shows the zoom while the fingers move, and draws the document only once they lift', async () => {
    const drawn: number[] = [];
    function Viewer() {
      const [zoom, setZoom] = useState(1);
      const body = useRef<HTMLDivElement>(null);
      const live = usePinchZoom(body, zoom, setZoom, 1);
      drawn.push(zoom);
      return (
        <div ref={body}>
          <ZoomControls zoom={zoom} live={live} setZoom={setZoom} />
          <div data-scroll-frame>
            <p data-zoom-content>page</p>
          </div>
        </div>
      );
    }
    await act(async () => root.render(<Viewer />));
    const fingers = (type: string, ...x: number[]) => {
      const e = Object.assign(new Event(type, { bubbles: true, cancelable: true }), { touches: x.map((clientX) => ({ clientX, clientY: 0 })) });
      act(() => void host.querySelector('p')!.dispatchEvent(e));
    };
    const number = () => host.querySelector('input')!.value;
    fingers('touchstart', 100, 200);
    fingers('touchmove', 75, 225);
    expect(number()).toBe('150');
    fingers('touchmove', 50, 250);
    expect(number()).toBe('200');
    expect(new Set(drawn)).toEqual(new Set([1]));
    fingers('touchend', 50);
    expect(number()).toBe('200');
    expect(new Set(drawn)).toEqual(new Set([1, 2]));
  });
});

describe('PullDown', () => {
  const touch = (type: string, y: number) => {
    const e = new Event(type, { bubbles: true }) as Event & { touches: object[] };
    e.touches = [{ clientX: 50, clientY: y }];
    return act(async () => void host.querySelector('p')!.dispatchEvent(e));
  };
  it('keeps the search out of the way until the page is pulled down at its top', async () => {
    await act(async () =>
      root.render(
        <div data-pull-area>
          <PullDown>
            <input />
          </PullDown>
          <p>list</p>
        </div>,
      ),
    );
    const box = host.querySelector('[data-pulled]')!;
    expect(box.getAttribute('data-pulled')).toBe('false');
    await touch('touchstart', 100);
    await touch('touchmove', 120);
    expect(box.getAttribute('data-pulled')).toBe('false');
    await touch('touchmove', 160);
    expect(box.getAttribute('data-pulled')).toBe('true');
  });
});

describe('a file on a phone', () => {
  it('opens as a screen of its own, and goes back', async () => {
    let page: ReturnType<typeof useFilePage> = null;
    let open: ReturnType<typeof useFileViewer>['openFile'] = () => {};
    function Grab() {
      page = useFilePage();
      open = useFileViewer().openFile;
      return null;
    }
    await act(async () =>
      root.render(
        <MemoryRouter>
          <FileViewerProvider>
            <Grab />
          </FileViewerProvider>
        </MemoryRouter>,
      ),
    );
    await act(async () => open('https://school.test/courses/1/files/42', 'Notes.pdf'));
    expect(page!.file.name).toBe('Notes.pdf');
    expect(host.textContent).not.toContain('modal');
    await act(async () => page!.close());
    expect(page).toBeNull();
  });
});
