// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { SectionOrder } from './SectionOrder';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => vi.restoreAllMocks());

it('keeps a unit dragged up, and its drop line, below the course’s tabs, and scrolls before the finger is on them', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const onMove = vi.fn();
  await act(async () =>
    root.render(
      <main>
        <header data-course-header="" />
        <SectionOrder sections={['One', 'Two', 'Three', 'Four'].map((title) => ({ key: title, title, icon: 'folder' }))} onMove={onMove} />
      </main>,
    ),
  );
  let landed = 0;
  // Rows 50 px high from 70 px down; the tabs end at 90, over the first one's top.
  const rows = [...host.querySelectorAll('[data-reorder-row]')];
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const i = rows.indexOf(this);
    const [top, height] = i >= 0 ? [i === 3 && landed ? landed : 70 + i * 50, 50] : this.localName === 'ul' ? [70, 200] : this.localName === 'header' ? [48, 42] : [0, 700];
    return { top, height, bottom: top + height, left: 0, right: 300, width: 300, x: 0, y: top } as DOMRect;
  });
  const page = document.documentElement;
  const handle = host.querySelector('button[aria-label="Drag Four to reorder"]')!;
  const finger = (type: string, y: number) => act(async () => void handle.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, pointerType: 'touch', isPrimary: true, clientY: y })));
  await finger('pointerdown', 240);
  await finger('pointermove', 60); // on the tabs
  expect(rows[3].querySelector<HTMLElement>('[style]')!.style.getPropertyValue('translate')).toBe('0 -130px');
  const line = host.querySelector<HTMLElement>('[data-reorder-row] > [aria-hidden]')!;
  expect(rows.indexOf(line.parentElement!)).toBe(0);
  expect(line.style.getPropertyValue('translate')).toBe('0 20px'); // the first row starts under the tabs
  page.scrollTop = 500;
  landed = 60;
  await finger('pointerup', 60);
  expect(onMove).toHaveBeenCalledWith(3, 0);
  // While it lands the page does not follow a neighbor; afterwards it may again.
  expect(page.style.getPropertyValue('overflow-anchor') || (page.style as { overflowAnchor?: string }).overflowAnchor).toBe('none');
  await act(() => new Promise((done) => setTimeout(done, 60)));
  expect((page.style as { overflowAnchor?: string }).overflowAnchor).toBe('');
  expect(page.scrollTop).toBe(470); // it would start 30 px under the tabs
  landed = 0;

  page.scrollTop = 500;
  await finger('pointerdown', 240);
  await finger('pointermove', 140); // below the tabs, near them
  await act(() => new Promise((done) => setTimeout(done, 60)));
  expect(page.scrollTop).toBeLessThan(500);
  await finger('pointercancel', 140);
  act(() => root.unmount());
  host.remove();
});
