import type { MouseEvent } from 'react';
import { getLocale, t } from '../../i18n';
import { assignmentTone, isDone, isFaded } from '../../lib/assignmentState';
import type { CalItem } from '../../lib/calendarLayout';
import { withClock } from '../../lib/systemClock';
import { UiIcon } from '../icons';

// What the calendar's views share: an item's colors, its mark, its name for screen readers, dates in words.

/** Opens an item's details, beside what was clicked. */
export type OpenItem = (item: CalItem, at: DOMRect) => void;

export const dayLabel = (d: Date, opts: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'long', day: 'numeric' }) => d.toLocaleDateString(getLocale(), opts);
export const clockTime = (ms: number) => new Date(ms).toLocaleTimeString(getLocale(), withClock({ hour: 'numeric', minute: '2-digit' }));

/** The time in a small space: "10 AM" for 10:00 AM. */
const shortTime = (ms: number) => clockTime(ms).replace(/:00(?=\s?[ap]\.?\s?m)/i, '');

/** An event's box: its calendar's color, light enough behind the text in both themes; solid while its details are open. */
export function boxStyle(color: string, open: boolean) {
  return open ? { backgroundColor: color, color: '#fff' } : { backgroundColor: `color-mix(in srgb, ${color} 20%, var(--ui-surface))`, color: `color-mix(in srgb, ${color} 55%, var(--ui-label))` };
}

/**
 * The mark before a timed item: a bar in its calendar's color for an event; for work and notes a circle, as Apple's
 * Calendar shows reminders, ticked once handed in and red with "!" when missing.
 */
export function ItemMark({ item }: { item: CalItem }) {
  if (item.kind === 'event') return <span aria-hidden className="h-3 w-[3px] shrink-0 rounded-full" style={{ backgroundColor: item.color }} />;
  if (item.kind === 'work') {
    const tone = assignmentTone(item.work);
    if (tone === 'done')
      return (
        <span aria-hidden className="grid h-3 w-3 shrink-0 place-items-center rounded-full text-white" style={{ backgroundColor: item.color }}>
          <UiIcon name="check" className="h-2 w-2 stroke-[4]" />
        </span>
      );
    if (tone !== 'todo')
      return (
        <span aria-hidden className="grid h-3 w-3 shrink-0 place-items-center rounded-full bg-red-600 text-[9px] font-bold leading-none text-white">
          !
        </span>
      );
  }
  return <span aria-hidden className="h-3 w-3 shrink-0 rounded-full border-[1.5px]" style={{ borderColor: item.color }} />;
}

/** What a screen reader says for an item: its name, its time and, for work, how it stands. */
export function itemLabel(item: CalItem): string {
  const parts = [item.title];
  if (item.kind === 'note') parts.push(t('Note'));
  else if (item.kind === 'work') {
    const tone = assignmentTone(item.work);
    if (item.start) parts.push(t('Due {time}', { time: clockTime(item.start) }));
    parts.push(tone === 'done' ? t('Submitted') : tone === 'todo' ? t('To do') : t('Missing'));
  } else parts.push(item.bar ? t('All day') : clockTime(item.start!));
  return parts.join(', ');
}

const press = (item: CalItem, onOpen: OpenItem) => (e: MouseEvent<HTMLElement>) => {
  e.stopPropagation(); // not a click on the day behind it
  onOpen(item, e.currentTarget.getBoundingClientRect());
};

/** A bar across days ("all day"), cut straight where it goes on into another week. */
export function Bar({ item, starts = true, ends = true, open, onOpen }: { item: CalItem; starts?: boolean; ends?: boolean; open: boolean; onOpen: OpenItem }) {
  return (
    <button
      type="button"
      data-item={item.key}
      aria-label={itemLabel(item)}
      onClick={press(item, onOpen)}
      style={boxStyle(item.color, open)}
      className={`block h-full w-full truncate px-1.5 text-left text-[11px] font-medium leading-[18px] ${starts ? 'rounded-l' : ''} ${ends ? 'rounded-r' : ''}`}
    >
      {item.title}
    </button>
  );
}

let ruler: CanvasRenderingContext2D | null | undefined;
/** Whether a Line `width` px wide (0: not known) cuts the item's name, measured as Line draws it. */
export function lineIsCut(item: CalItem, width: number): boolean {
  if (width <= 0) return false;
  ruler ??= document.createElement('canvas').getContext('2d');
  if (!ruler) return false;
  ruler.font = `11px ${getComputedStyle(document.body).fontFamily}`;
  const inside = width - 8; // px-1
  const mark = (item.kind === 'event' ? 3 : 12) + 4;
  const time = inside >= 128 && item.start !== null ? ruler.measureText(shortTime(item.start)).width + 4 : 0;
  return ruler.measureText(item.title).width > inside - mark - time;
}

/** One line: the mark, the name and, with room for both, the time at the right. `tall`: the name on two lines. */
export function Line({ item, open, onOpen, time = true, tall = false }: { item: CalItem; open: boolean; onOpen: OpenItem; time?: boolean; tall?: boolean }) {
  const done = item.kind === 'work' && isDone(item.work);
  const missing = item.kind === 'work' && !done && assignmentTone(item.work) !== 'todo';
  return (
    <button
      type="button"
      data-item={item.key}
      aria-label={itemLabel(item)}
      onClick={press(item, onOpen)}
      style={open ? boxStyle(item.color, true) : undefined}
      className={`@container flex h-full w-full ${tall ? 'items-start py-0.5' : 'items-center'} gap-1 rounded text-left text-[11px] ${tall ? 'pl-1 leading-[15px]' : 'px-1 leading-[18px]'} ${open ? '' : 'hover:bg-fill'} ${item.kind === 'work' && isFaded(item.work) && !open ? 'opacity-60' : ''}`}
    >
      {tall ? (
        <span className="flex h-[15px] shrink-0 items-center">
          <ItemMark item={item} />
        </span>
      ) : (
        <ItemMark item={item} />
      )}
      <span className={`min-w-0 flex-1 ${tall ? 'line-clamp-2 wrap-break-word' : 'truncate'} ${missing && !open ? 'text-red-700 dark:text-red-400' : ''}`}>{item.title}</span>
      {time && item.start !== null && <span className={`hidden shrink-0 tabular-nums @[8rem]:inline ${open ? '' : 'text-muted'}`}>{shortTime(item.start)}</span>}
    </button>
  );
}
