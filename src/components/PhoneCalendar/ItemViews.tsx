import { getLocale, t } from '../../i18n';
import { assignmentTone } from '../../lib/assignmentState';
import { eventTime, keyDate } from '../../lib/calendar';
import type { CalItem, Placed } from '../../lib/calendarLayout';
import { withClock } from '../../lib/systemClock';
import { UiIcon } from '../icons';
import { usePhoneCalendar } from './CalendarContext';
import { placeOf } from './model';

// How one item looks: a line of a week, a row in a list. Work to hand in has a circle, ticked once it is in (as
// reminders have in Apple's Calendar); an event has its calendar's color behind it; a note has a dashed outline.

export const dayText = (day: string | Date, options: Intl.DateTimeFormatOptions): string => {
  const text = (typeof day === 'string' ? keyDate(day) : day).toLocaleDateString(getLocale(), options);
  return text.charAt(0).toUpperCase() + text.slice(1); // "lunes, 21 de diciembre" starts a line here
};
export const clockText = (at: number | Date): string => new Date(at).toLocaleTimeString(getLocale(), withClock({ hour: 'numeric', minute: '2-digit' }));

export const tint = (color: string, percent = 22) => ({ backgroundColor: `color-mix(in srgb, ${color} ${percent}%, transparent)` });

const isDoneItem = (i: CalItem) => i.kind === 'work' && assignmentTone(i.work) === 'done';
const isLateItem = (i: CalItem) => i.kind === 'work' && ['missing', 'closed'].includes(assignmentTone(i.work));

/** The circle of work to hand in: filled with a tick once it is. */
export function WorkMark({ item, className }: { item: CalItem; className: string }) {
  const done = isDoneItem(item);
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-full border-[1.5px] text-white ${className}`} style={{ borderColor: item.color, backgroundColor: done ? item.color : undefined }}>
      {done && <UiIcon name="check" className="h-[80%] w-[80%] [stroke-width:4]" />}
    </span>
  );
}

/** An item on its line of a month's week: only its color (`plain`), or its name on it. */
export function WeekBar({ placed: p, plain }: { placed: Placed; plain?: boolean }) {
  const { item } = p;
  const ends = `${p.starts ? 'rounded-l-[3px] ml-px' : ''} ${p.ends ? 'rounded-r-[3px] mr-px' : ''}`;
  const place = { gridColumn: `${p.from + 1} / ${p.to + 2}`, gridRow: p.line + 1 };
  const done = isDoneItem(item);
  if (plain) return <span style={{ ...place, backgroundColor: item.color }} className={`my-px min-w-0 ${ends} ${done ? 'opacity-40' : ''}`} />;
  return (
    <span
      style={{ ...place, ...(item.kind === 'event' ? tint(item.color, item.bar ? 32 : 18) : {}) }}
      className={`my-px flex min-w-0 items-center gap-0.5 overflow-hidden px-0.5 text-[10px] leading-[13px] ${ends} ${item.kind === 'note' ? 'border border-dashed border-control' : ''} ${done ? 'opacity-50' : ''} ${isLateItem(item) ? 'text-red-700 dark:text-red-400' : ''}`}
    >
      {item.kind === 'work' ? <WorkMark item={item} className="h-2 w-2 border-[1px]" /> : item.kind === 'event' && !item.bar && <span className="h-full w-0.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />}
      <span className="overflow-hidden whitespace-nowrap">{item.title}</span>
    </span>
  );
}

/** When an item is, on one day of it: its hour, when it is due, or all day. */
export function whenText(item: CalItem): string {
  if (item.bar && item.days.length > 0) return t('All day');
  if (item.kind === 'event') return item.event.start_at || item.event.all_day ? eventTime(item.event) : '';
  if (item.kind === 'work') return item.start ? t('Due {time}', { time: clockText(item.start) }) : '';
  return t('Note');
}

/** An item in a list: its color, its name and course, and when on the right. */
export function ItemRow({ item, day }: { item: CalItem; day?: string }) {
  const { open, sources, today } = usePhoneCalendar();
  const [from, to] = item.kind === 'event' && !item.bar && item.start ? [clockText(item.start), item.end && item.end !== item.start ? clockText(item.end) : null] : [whenText(item), null];
  const done = isDoneItem(item);
  const late = isLateItem(item);
  const status = done ? t('Submitted') : late ? t('Missing') : null;
  return (
    <button type="button" onClick={() => open(item)} data-item={item.key} className={`flex w-full items-center gap-3 px-4 py-2.5 text-left active:bg-fill ${day && day < today && !late ? 'opacity-60' : ''}`}>
      {item.kind === 'work' ? <WorkMark item={item} className="h-5 w-5" /> : <span aria-hidden className={`w-1 shrink-0 self-stretch rounded-full ${item.kind === 'note' ? 'opacity-50' : ''}`} style={{ backgroundColor: item.color }} />}
      <span className="min-w-0 flex-1">
        <span className={`line-clamp-2 text-[15px] font-medium leading-snug ${done ? 'text-muted' : ''}`}>{item.title}</span>
        <span className="block truncate text-[13px] text-muted">
          {status && <span className={late ? 'text-red-700 dark:text-red-400' : ''}>{status}</span>}
          {[status ? '' : null, placeOf(item, sources), item.kind === 'event' ? item.event.location_name : null].filter((x) => x != null).join(' · ')}
        </span>
      </span>
      <span className="max-w-24 shrink-0 text-right text-[13px] tabular-nums leading-snug">
        <span className="block">{from}</span>
        {to && <span className="block text-muted">{to}</span>}
      </span>
    </button>
  );
}
