import { useEffect, useRef, useState } from 'react';
import { useEscape } from '../../hooks/useEscape';
import { t } from '../../i18n';
import { keepFocus } from '../../lib/keepFocus';
import { closeWelcome, openWelcome } from '../../lib/welcome';
import { buttonClass, cardClass } from '../ui';

// "Show me around": one sidebar entry at a time lit up, with a note beside it. An entry is found by its data-tour name
// (Sidebar.tsx); one that is not there (hidden in Settings) is left out.

interface Stop {
  target: string;
  title: string;
  text: string;
}
const stops = (): Stop[] => [
  { target: 'dashboard', title: t('Dashboard'), text: t('Start here: your to-do list, and each course with its grade and what is due soon.') },
  { target: 'assignments', title: t('All assignments'), text: t('The work from all your courses in one list: what is pending and what is done.') },
  { target: 'calendar', title: t('Calendar'), text: t('Due dates and events from all your courses.') },
  { target: 'messages', title: t('Messages'), text: t('Your Canvas inbox as conversations. Write to teachers and classmates from here.') },
  { target: 'courses', title: t('Your courses'), text: t('Open one for its pages, assignments, files and people. The ring is your current grade; click it to see how it adds up.') },
  { target: 'settings', title: t('Settings'), text: t('Choose your courses, their icons and colors, and how Courseline looks. This tour is there too, under General.') },
];

const GAP = 12;
const NOTE_WIDTH = 320;

interface Place {
  light: { left: number; top: number; width: number; height: number };
  note: { left: number; top: number };
}

/** The lit area (cut to the window) and the note: beside it where there is room, else under or over it. */
export function placeNote(target: { left: number; top: number; right: number; bottom: number }, noteHeight: number, width: number, height: number): Place {
  const top = Math.max(4, target.top - 4);
  const left = Math.max(4, target.left - 4);
  const bottom = Math.min(height - 4, target.bottom + 4);
  const right = Math.min(width - 4, target.right + 4);
  const keep = (value: number, size: number, room: number) => Math.max(GAP, Math.min(value, room - size - GAP));
  const beside = right + GAP + NOTE_WIDTH + GAP <= width;
  const under = bottom + GAP + noteHeight + GAP <= height;
  return {
    light: { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) },
    note: beside
      ? { left: right + GAP, top: keep(top, noteHeight, height) }
      : { left: keep(left, NOTE_WIDTH, width), top: keep(under ? bottom + GAP : top - GAP - noteHeight, noteHeight, height) },
  };
}

export function Tour({ onMenu }: { onMenu: (open: boolean) => void }) {
  const [list] = useState(() => stops().filter((s) => document.querySelector(`[data-tour="${s.target}"]`)));
  const [at, setAt] = useState(0);
  const [place, setPlace] = useState<Place | null>(null);
  const note = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const stop = list[at];
  const last = at === list.length - 1;

  // On a phone the sidebar is a drawer: open for the tour.
  useEffect(() => {
    onMenu(true);
    return () => onMenu(false);
  }, [onMenu]);

  // Followed frame by frame: the drawer slides in, courses load and the window changes size under it.
  useEffect(() => {
    if (!stop) return closeWelcome();
    document.querySelector(`[data-tour="${stop.target}"]`)?.scrollIntoView?.({ block: 'nearest' });
    let frame = 0;
    let before = '';
    const follow = () => {
      const target = document.querySelector(`[data-tour="${stop.target}"]`);
      if (target) {
        const now = placeNote(target.getBoundingClientRect(), note.current?.offsetHeight ?? 0, window.innerWidth, window.innerHeight);
        const key = JSON.stringify(now);
        if (key !== before) setPlace(now);
        before = key;
      }
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [stop]);

  // On the step's main button, once the note is placed: hidden until then, it cannot take the focus.
  const placed = !!place;
  useEffect(() => {
    if (placed) next.current?.focus({ preventScroll: true });
  }, [placed, stop]);

  useEscape(closeWelcome);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setAt((i) => Math.min(i + 1, list.length - 1));
      if (e.key === 'ArrowLeft') setAt((i) => Math.max(i - 1, 0));
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [list.length]);

  if (!stop) return null;
  return (
    // `tabIndex`: a press beside the note leaves the focus on the tour, so Tab still goes to the note.
    <div role="dialog" aria-modal="true" aria-label={t('Tour of Courseline')} tabIndex={-1} onKeyDown={(e) => keepFocus(e, note.current!)} className="fixed inset-0 z-50 outline-none">
      {/* The dimming is the lit area's own shadow, so the area itself stays as it is. */}
      <div aria-hidden style={place?.light} className="pointer-events-none fixed rounded-lg shadow-[0_0_0_200vmax_rgb(0_0_0/0.5)] ring-2 ring-accent-500" />
      <div
        ref={note}
        style={{ ...place?.note, width: NOTE_WIDTH, visibility: place ? undefined : 'hidden' }}
        className={`fixed max-w-[calc(100vw-1.5rem)] p-4 shadow-xl ${cardClass}`}
      >
        <div aria-live="polite">
          <p className="text-xs text-muted">{t('{n} of {total}', { n: at + 1, total: list.length })}</p>
          <h2 className="mt-1 font-semibold">{stop.title}</h2>
          <p className="mt-1 text-sm text-muted">{stop.text}</p>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={closeWelcome} className={buttonClass('ghost', 'sm')}>
            {last ? t('Finish') : t('End the tour')}
          </button>
          {/* `ml-auto`: at the right too when the last step's longer button puts them on a line of their own. */}
          <span className="ml-auto flex gap-2">
            {at > 0 && (
              <button type="button" onClick={() => setAt(at - 1)} className={buttonClass('secondary', 'sm')}>
                {t('Back')}
              </button>
            )}
            <button ref={next} type="button" onClick={() => (last ? openWelcome('courses') : setAt(at + 1))} className={buttonClass('primary', 'sm')}>
              {last ? t('Set up my courses') : t('Next')}
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}
