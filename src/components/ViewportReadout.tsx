import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { watchQuietFocus } from '../lib/quietFocus';
import { VERSION } from '../lib/version';

// For finding out what a real iPhone does with the keyboard, which nothing else here can show: tap "Courseline" in the
// header five times to open or close it, tap a field, and take a screenshot, or a screen recording: the last line is
// a timeline (ms since it opened) of iOS's height and offset next to the frame's own --app-top, and of the focus. English only, and not in the menus: it is
// for whoever fixes the app. The first line starts with the commit of the build.
//
// While it is open, the message box of a conversation is also hidden for a moment as it gets the focus (HIDE and SHOW in
// the timeline), a trial to keep iOS from sliding the page: lib/quietFocus.ts.

const px = (n: number | undefined) => (n === undefined ? '-' : Math.round(n * 10) / 10);

function measure() {
  const root = document.documentElement;
  const view = window.visualViewport;
  const frame = document.querySelector('.app-shell')?.getBoundingClientRect();
  const field = document.activeElement;
  const at = field?.getBoundingClientRect();
  return [
    `inner ${innerHeight} client ${root.clientHeight} screen ${screen.height}`,
    `view h ${px(view?.height)} offTop ${px(view?.offsetTop)} pageTop ${px(view?.pageTop)} x${px(view?.scale)}`,
    `scrollY ${px(scrollY)} body ${px(document.body.scrollTop)} doc ${root.scrollHeight}`,
    `--app-top ${root.style.getPropertyValue('--app-top') || '-'} --app-height ${root.style.getPropertyValue('--app-height') || '-'} kb ${root.hasAttribute('data-keyboard') ? 1 : 0}`,
    `frame ${px(frame?.top)} to ${px(frame?.bottom)} field ${field?.tagName.toLowerCase()} ${px(at?.top)} to ${px(at?.bottom)}`,
  ];
}

const about = () => {
  const standalone = matchMedia('(display-mode: standalone)').matches || !!(navigator as { standalone?: boolean }).standalone;
  return `${VERSION} · ${standalone ? 'home screen' : 'browser'} · ${/OS (\d+[_\d]*)/.exec(navigator.userAgent)?.[1] ?? '?'} · Version ${/Version\/([\d.]+)/.exec(navigator.userAgent)?.[1] ?? '?'}`;
};

export function ViewportReadout() {
  const [now, setNow] = useState(measure);
  const [past, setPast] = useState<string[]>([]);
  const start = useRef(performance.now());
  const last = useRef('');
  const note = (what: string) => setPast((p) => [...p, `${Math.round(performance.now() - start.current)} ${what}`].slice(-20));
  useEffect(() => {
    const focus = (e: FocusEvent) => note(`${e.type === 'focusin' ? 'IN' : 'OUT'} ${(e.target as Element | null)?.tagName?.toLowerCase() ?? ''}`);
    document.addEventListener('focusin', focus);
    const stop = watchQuietFocus(note);
    document.addEventListener('focusout', focus);
    return () => {
      stop();
      document.removeEventListener('focusin', focus);
      document.removeEventListener('focusout', focus);
    };
  }, []);
  useEffect(() => {
    let frame = 0;
    const look = () => {
      setNow((was) => {
        const next = measure();
        return next.join() === was.join() ? was : next;
      });
      // The way here, as well as where it ended: height and offset each time they change.
      const view = window.visualViewport;
      const top = document.documentElement.style.getPropertyValue('--app-top').replace('px', '') || '-';
      const step = `${px(view?.height)}/${px(view?.offsetTop)}/${top}`;
      if (step !== last.current) {
        last.current = step;
        note(step);
      }
      frame = requestAnimationFrame(look);
    };
    look();
    return () => cancelAnimationFrame(frame);
  }, []);
  // In the middle of what is visible by its own sums, not by the variables it is there to check.
  const view = window.visualViewport;
  return createPortal(
    <div aria-hidden style={{ top: (view?.offsetTop ?? 0) + (view?.height ?? innerHeight) * 0.3 }} className="pointer-events-none fixed inset-x-2 z-[60] rounded-lg bg-black/80 p-2 font-mono text-[10px] leading-snug text-white">
      {[about(), ...now, `ms h/offTop/--app-top: ${past.join(' | ')}`].map((line, i) => (
        <p key={i}>{line}</p>
      ))}
    </div>,
    document.body,
  );
}
