import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from 'react';
import { getLocale, t } from '../../i18n';
import { formatClock } from '../../lib/format';
import { assignmentTone } from '../../lib/assignmentState';
import { eventTime } from '../../lib/calendar';
import { dayBlocks, type CalItem } from '../../lib/calendarLayout';
import { currentHourCycle, withClock } from '../../lib/systemClock';
import { ErrorMessage } from '../ui';
import { useMonthItems, usePhoneCalendar } from './CalendarContext';
import { clockText, dayText, tint, WorkMark } from './ItemViews';
import { monthOf } from './model';
import { MIDDLE } from './Pager';
import { usePinchStep } from './usePinchStep';

/** An hour's height in px to begin with, and how far two fingers take it. */
const HOUR = 56;
const HOURS = { least: 32, most: 160 };
/** A finger held this long on a free hour starts an event there, in ms. */
const HOLD = 500;

/** Where the hours are scrolled to and how tall they are: the same for the days before and after, so a swipe keeps both. */
export function useSharedScroll() {
  const areas = useRef(new Set<HTMLElement>());
  const top = useRef<number | null>(null);
  const [hour, setHour] = useState(HOUR);
  return { areas, top, hour, setHour };
}
type SharedScroll = ReturnType<typeof useSharedScroll>;

/** "9 AM", or "09:00" on a 24-hour clock. */
const hourText = (h: number) => new Date(2023, 0, 1, h).toLocaleTimeString(getLocale(), withClock(currentHourCycle() === 'h12' ? { hour: 'numeric' } : { hour: '2-digit', minute: '2-digit' }));

const useNow = () => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
};

/** The hours of one day, or of two side by side: what lasts all day and what is due on top, events at their hour. */
export function Timeline({ days, scroll }: { days: string[]; scroll: SharedScroll }) {
  const { today } = usePhoneCalendar();
  const area = useRef<HTMLDivElement>(null);
  const { areas, top, hour } = scroll;
  const now = useNow();
  const minute = now.getHours() * 60 + now.getMinutes();
  const showsNow = days.includes(today);

  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    // First seen: an hour and a half before now, today; else the morning.
    top.current ??= Math.max(0, (showsNow ? minute / 60 - 1.5 : 7.5) * hour);
    el.scrollTop = top.current;
    const all = areas.current;
    all.add(el);
    const follow = () => {
      // Only the one in sight leads; the others follow it (their own scroll events change nothing).
      if (el.closest('[inert]')) return;
      top.current = el.scrollTop;
      for (const other of all) if (other !== el) other.scrollTop = el.scrollTop;
    };
    el.addEventListener('scroll', follow, { passive: true });
    return () => {
      all.delete(el);
      el.removeEventListener('scroll', follow);
    };
    // Once per page of the strip: the scroll is the student's from then on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  usePinchHours(area, scroll);

  const columns = days.length === 2 ? 'grid-cols-2' : 'grid-cols-1';
  return (
    <div className="flex h-full flex-col">
      <div className="flex max-h-[34%] shrink-0 overflow-y-auto border-b border-separator [&:not(:has(button))]:hidden">
        <span className="w-12 shrink-0 py-1.5 pr-1.5 pl-2 text-right text-[10px] leading-tight text-muted">{t('all day')}</span>
        <div className={`grid min-w-0 flex-1 ${columns} divide-x divide-separator`}>
          {days.map((d) => (
            <AllDay key={d} day={d} />
          ))}
        </div>
      </div>
      <div ref={area} className="relative min-h-0 flex-1 overflow-y-auto [touch-action:pan-y]">
        <div className="relative mt-2 mb-24 flex" style={{ height: 24 * hour }}>
          <HourLabels hour={hour} minute={showsNow ? minute : null} now={now} />
          <div className={`relative grid min-w-0 flex-1 ${columns} divide-x divide-separator`}>
            <HourLines hour={hour} />
            {days.map((d) => (
              <Hours key={d} day={d} hour={hour} minute={d === today ? minute : null} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Two fingers make the hours taller or shorter, about the middle of what is in sight. */
function usePinchHours(area: RefObject<HTMLDivElement | null>, { hour, setHour }: SharedScroll) {
  usePinchStep(area, (scale) => {
    const next = Math.round(Math.min(HOURS.most, Math.max(HOURS.least, hour * scale)));
    if (Math.abs(next - hour) < 2) return false;
    const el = area.current!;
    const middle = (el.scrollTop + el.clientHeight / 2) / hour;
    setHour(next);
    requestAnimationFrame(() => (el.scrollTop = middle * next - el.clientHeight / 2));
    return true;
  });
}

/** The hours down the left; the one next to the red time gives way to it. `minute`: now, when today is in sight. */
function HourLabels({ hour, minute, now }: { hour: number; minute: number | null; now: Date }) {
  return (
    <div aria-hidden className="relative w-12 shrink-0">
      {Array.from({ length: 25 }, (_, h) => (
        <span key={h} style={{ top: h * hour }} className={`absolute right-1.5 -translate-y-1/2 text-[10px] whitespace-nowrap text-muted ${minute !== null && Math.abs(h * 60 - minute) < 12 ? 'invisible' : ''}`}>
          {hourText(h)}
        </span>
      ))}
      {minute !== null && (
        <span style={{ top: (minute / 60) * hour }} className="absolute right-0.5 z-20 -translate-y-1/2 rounded-full bg-red-600 px-1 py-px text-[10px] font-semibold whitespace-nowrap text-white">
          {formatClock(now)}
        </span>
      )}
    </div>
  );
}

function HourLines({ hour }: { hour: number }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {Array.from({ length: 25 }, (_, h) => (
        <span key={h} style={{ top: h * hour }} className="absolute inset-x-0 border-t border-separator" />
      ))}
    </div>
  );
}

/**
 * Two days in sight, as the iPhone's: the hours stay at the left while the days move under the finger a day at a time
 * (Pager's `strips`, `visible` 2), so any two days in a row can be shown. `days`: the strip's, `shown`: those in sight.
 * The names, what lasts all day and the hours are three strips that move together, so the days stay one under another.
 */
export function DaysTimeline({ days, shown, scroll }: { days: string[]; shown: string[]; scroll: SharedScroll }) {
  const { today } = usePhoneCalendar();
  const area = useRef<HTMLDivElement>(null);
  const { top, hour } = scroll;
  const now = useNow();
  const minute = now.getHours() * 60 + now.getMinutes();
  const showsNow = shown.includes(today);
  useLayoutEffect(() => {
    const el = area.current!;
    top.current ??= Math.max(0, (showsNow ? minute / 60 - 1.5 : 7.5) * hour);
    el.scrollTop = top.current;
    const keep = () => (top.current = el.scrollTop);
    el.addEventListener('scroll', keep, { passive: true });
    return () => el.removeEventListener('scroll', keep);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  usePinchHours(area, scroll);
  // A day's cell: half of what is in sight, and out of reach of the keyboard and a screen reader while out of sight.
  const cell = (d: string) => ({ ref: (el: HTMLDivElement | null) => void (el && (el.inert = !shown.includes(d))), className: 'min-w-1/2 max-w-1/2 border-l border-separator' });
  const strip = (className: string, children: (d: string) => ReactNode) => (
    <div className="min-w-0 flex-1 overflow-x-clip">
      <div data-strip="" className={`flex w-full ${className}`} style={{ transform: MIDDLE }}>
        {days.map((d) => (
          <div key={d} {...cell(d)}>
            {children(d)}
          </div>
        ))}
      </div>
    </div>
  );
  return (
    <div className="flex h-full w-full min-w-0 flex-col">
      <h1 aria-live="polite" className="sr-only">
        {shown.map((d) => dayText(d, { weekday: 'long', month: 'long', day: 'numeric' })).join(', ')}
      </h1>
      <div aria-hidden className="flex shrink-0 border-b border-separator pb-2 text-center text-[15px] font-medium">
        <span className="w-12 shrink-0" />
        {strip('', (d) => dayText(d, { weekday: 'short', month: 'short', day: 'numeric' }))}
      </div>
      <div className="flex max-h-[34%] shrink-0 overflow-y-auto border-b border-separator [&:not(:has(button))]:hidden">
        <span className="w-12 shrink-0 py-1.5 pr-1.5 pl-2 text-right text-[10px] leading-tight text-muted">{t('all day')}</span>
        {strip('items-stretch', (d) => <AllDay day={d} />)}
      </div>
      <div ref={area} className="relative min-h-0 flex-1 overflow-y-auto [touch-action:pan-y]">
        <div className="relative mt-2 mb-24 flex" style={{ height: 24 * hour }}>
          <HourLabels hour={hour} minute={showsNow ? minute : null} now={now} />
          <div className="relative min-w-0 flex-1">
            <HourLines hour={hour} />
            {strip('h-full', (d) => <Hours day={d} hour={hour} minute={d === today ? minute : null} />)}
          </div>
        </div>
      </div>
    </div>
  );
}

/** What has no hour of its own on this day: events that last all day, work due (with its time), notes. */
function AllDay({ day }: { day: string }) {
  const { open } = usePhoneCalendar();
  const { byDay, error, refetch } = useMonthItems(monthOf(day));
  const items = (byDay.get(day) ?? []).filter((i) => i.bar || i.kind !== 'event');
  return (
    <div className="flex min-h-7 min-w-0 flex-col gap-0.5 p-1">
      {error && <ErrorMessage error={error} onRetry={refetch} />}
      {items.map((i) => (
        <StripItem key={i.key} item={i} onOpen={() => open(i)} />
      ))}
    </div>
  );
}

function StripItem({ item, onOpen }: { item: CalItem; onOpen: () => void }) {
  const tone = item.kind === 'work' ? assignmentTone(item.work) : null;
  const late = tone === 'missing' || tone === 'closed';
  return (
    <button
      type="button"
      onClick={onOpen}
      data-item={item.key}
      style={item.kind === 'event' ? tint(item.color, 32) : undefined}
      className={`flex min-h-7 w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-[13px] leading-tight ${item.kind === 'event' ? '' : item.kind === 'note' ? 'border border-dashed border-control' : 'bg-fill'} ${tone === 'done' ? 'text-muted' : ''}`}
    >
      {item.kind === 'work' && <WorkMark item={item} className="h-4 w-4" />}
      <span className={`min-w-0 flex-1 truncate ${late ? 'text-red-700 dark:text-red-400' : ''}`}>{item.title}</span>
      {item.kind === 'work' && item.start !== null && <span className="shrink-0 text-[11px] tabular-nums text-muted">{clockText(item.start)}</span>}
    </button>
  );
}

/** One day's events at their hours. Holding a finger on a free hour adds an event there. */
function Hours({ day, hour, minute }: { day: string; hour: number; minute: number | null }) {
  const { open, add } = usePhoneCalendar();
  const { list } = useMonthItems(monthOf(day));
  const blocks = dayBlocks(list, day);
  const hold = useRef<ReturnType<typeof setTimeout>>(undefined);
  const from = useRef({ x: 0, y: 0 });
  const [held, setHeld] = useState<number | null>(null);
  const stop = () => {
    clearTimeout(hold.current);
    setHeld(null);
  };
  useEffect(() => () => clearTimeout(hold.current), []);
  const px = (minutes: number) => (minutes / 60) * hour;

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (!add || !e.isPrimary || e.target !== e.currentTarget) return;
    const at = Math.min(23, Math.max(0, Math.floor((e.clientY - e.currentTarget.getBoundingClientRect().top) / hour))) * 60;
    clearTimeout(hold.current);
    from.current = { x: e.clientX, y: e.clientY };
    hold.current = setTimeout(() => {
      setHeld(at);
      add(day, at);
      setTimeout(() => setHeld(null), 400);
    }, HOLD);
  };

  return (
    <div className="relative min-w-0 select-none [-webkit-touch-callout:none]" onPointerDown={down} onPointerMove={(e) => (Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > 6 ? stop() : undefined)} onPointerUp={stop} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()}>
      {held !== null && <span aria-hidden style={{ top: px(held), height: hour }} className="absolute inset-x-1 rounded-md bg-accent-500/40" />}
      {blocks.map((b) => {
        const height = px(b.bottom - b.top);
        return (
          <button
            key={b.item.key}
            type="button"
            onClick={() => open(b.item)}
            data-item={b.item.key}
            style={{ top: px(b.top), height: height - 1, left: `${(b.column / b.columns) * 100}%`, width: `calc(${100 / b.columns}% - 2px)`, borderColor: b.item.color }}
            className="absolute z-10 overflow-hidden rounded-md border-l-[3px] bg-page text-left"
          >
            {/* Its color over the page's, so the lines of the hours do not show through. */}
            <span style={tint(b.item.color, 24)} className="block h-full px-1.5 py-0.5 text-[12px] leading-tight">
              <span className="font-semibold">{b.item.title}</span>
              {height > 34 && <span className="block truncate text-[11px] text-muted">{b.item.kind === 'event' && (b.item.event.location_name || eventTime(b.item.event))}</span>}
            </span>
          </button>
        );
      })}
      {minute !== null && (
        <span aria-hidden style={{ top: px(minute) }} className="pointer-events-none absolute inset-x-0 z-20 -translate-y-1/2">
          <span className="absolute -left-1 h-2 w-2 -translate-y-[3px] rounded-full bg-red-600" />
          <span className="block border-t-[1.5px] border-red-600" />
        </span>
      )}
    </div>
  );
}
