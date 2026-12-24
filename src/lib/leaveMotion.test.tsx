import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useLeaveMotion } from './leaveMotion';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;
let animations: { onfinish?: () => void; frames: unknown; how: KeyframeAnimationOptions }[];

function Box({ extra, kind = 'dialog' }: { extra?: string; kind?: 'dialog' | 'sheet' }) {
  const ref = useRef<HTMLDivElement>(null);
  useLeaveMotion(ref, kind);
  return (
    <div ref={ref} role="dialog" aria-label="Box" className="box">
      <input id="name" defaultValue="" />
      {extra === 'iframe' && <iframe title="page" />}
    </div>
  );
}

beforeEach(() => {
  animations = [];
  Element.prototype.animate = function (frames: unknown, how: KeyframeAnimationOptions) {
    const a = { frames, how };
    animations.push(a);
    return a as unknown as Animation;
  } as Element['animate'];
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  document.documentElement.style.setProperty('--motion-dialog', '200ms');
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.documentElement.removeAttribute('style');
  Reflect.deleteProperty(Element.prototype, 'animate');
  vi.restoreAllMocks();
});
const box = () => host.querySelector<HTMLElement>('.box');
const show = (extra?: string) => act(async () => root.render(<p><Box extra={extra} /></p>));
const close = () => act(async () => root.render(<p />));

it('leaves a picture that nothing reaches, until it has faded', async () => {
  await show();
  const shown = box()!;
  shown.querySelector('input')!.value = 'typed';
  await close();
  expect(box()).toBe(shown);
  expect(shown.inert).toBe(true);
  expect(shown.style.pointerEvents).toBe('none');
  expect(shown.querySelector('input')!.value).toBe('typed');
  expect(host.querySelector('[role=dialog], [aria-label], [id]')).toBeNull();
  expect(animations[0].how.duration).toBe(200);
  animations[0].onfinish!();
  expect(box()).toBeNull();
});

it('is gone at once with reduced motion, and when it holds a page', async () => {
  await show('iframe');
  await close();
  expect(box()).toBeNull();
  document.documentElement.style.setProperty('--motion-dialog', '0s');
  await show();
  await close();
  expect(box()).toBeNull();
});

it('slides a sheet down from where it was pulled to', async () => {
  await act(async () => root.render(<p><Box kind="sheet" /></p>));
  const inner = box()!.firstElementChild as HTMLElement;
  inner.style.setProperty('translate', '0px 120px');
  await close();
  expect(animations.map((a) => a.frames)).toEqual([{ backgroundColor: 'transparent' }, [expect.objectContaining({ translate: '0px 120px' }), { translate: '0 100%', transform: 'none' }]]);
});
