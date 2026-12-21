import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getLocale, tn } from '../../i18n';
import { weekLines, type CalItem } from '../../lib/calendarLayout';
import { useMonthItems, usePhoneCalendar } from './CalendarContext';
import { dayText, WeekBar } from './ItemViews';
import { monthOf, monthsBetween, monthWeeks } from './model';
import { MONTH_MODES, type MonthMode } from './options';
import { usePinchStep } from './usePinchStep';

/** The month's name over its first day. The list mode has it in the title only. */
const NAME_HEIGHT = 34;
/** How each mode draws a week: its height, and how many lines of items it has room for, how tall each. */
const WEEK: Record<MonthMode, { height: number; lines: number; line: number }> = {
  compact: { height: 56, lines: 0, line: 0 },
  stacked: { height: 78, lines: 5, line: 7 },
  details: { height: 105, lines: 5, line: 15 },
  list: { height: 48, lines: 0, line: 0 },
};
/** A month scrolled past quickly does not ask Canvas for anything: it has to stay this long, in ms. */
const STAY = 200;
/** The scroll has to rest this long before the month in sight becomes the calendar's day. */
const REST = 180;
const NOTHING: ReadonlyMap<string, CalItem[]> = new Map();

/** The names of the week's days, over the months. */
export function WeekdayNames({ className = '' }: { className?: string }) {
  const { weekStart } = usePhoneCalendar();
  return (
    <div aria-hidden className={`grid grid-cols-7 text-center text-[11px] font-medium uppercase text-muted ${className}`}>
      {/* 2023-01-01 was a Sunday. */}
      {Array.from({ length: 7 }, (_, i) => (
        <span key={i}>{new Date(2023, 0, 1 + ((i + weekStart) % 7)).toLocaleDateString(getLocale(), { weekday: 'narrow' })}</span>
      ))}
    </div>
  );
}

/**
 * Months one under another, scrolled through without an end in sight. Only those near the screen are drawn; the others
 * keep their place, which their number of weeks tells. Two fingers go from one mode to the next.
 */
export function MonthView({
  months,
  day,
  mode,
  onMode,
  onMonth,
  onRest,
}: {
  months: string[];
  /** The calendar's day: its month is the one shown. */
  day: string;
  mode: MonthMode;
  onMode: (mode: MonthMode) => void;
  /** The month in sight, while scrolling. */
  onMonth: (month: string) => void;
  /** The month the scroll came to rest on. */
  onRest: (month: string) => void;
}) {
  const { weekStart } = usePhoneCalendar();
  const area = useRef<HTMLDivElement>(null);
  const paged = mode === 'list';
  const { tops, height } = useMemo(() => {
    let at = 0;
    const tops = months.map((m) => {
      const top = at;
      at += paged ? 6 * WEEK.list.height : NAME_HEIGHT + monthWeeks(m, weekStart).length * WEEK[mode].height;
      return top;
    });
    return { tops, height: at };
  }, [months, weekStart, mode, paged]);

  const index = Math.min(months.length - 1, Math.max(0, monthsBetween(months[0], monthOf(day))));
  const [seen, setSeen] = useState(index);
  const at = useRef(index);
  const calls = useRef({ onMonth, onRest });
  calls.current = { onMonth, onRest };

  // The day moved to another month (Today, or back from a day), or the mode changed the heights.
  const drawn = useRef(tops);
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    const same = drawn.current === tops && el.scrollTop > 0;
    drawn.current = tops;
    if (same && at.current === index) return;
    const near = same && Math.abs(at.current - index) <= 6 && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo?.({ top: tops[index], behavior: near ? 'smooth' : 'instant' });
    if (near) return;
    at.current = index;
    setSeen(index);
    calls.current.onMonth(months[index]);
  }, [index, tops, months]);

  useEffect(() => {
    const el = area.current;
    if (!el) return;
    let idle: ReturnType<typeof setTimeout> | undefined;
    let held = false;
    const rest = () => {
      clearTimeout(idle);
      idle = setTimeout(() => !held && calls.current.onRest(months[at.current]), REST);
    };
    const scroll = () => {
      // The month that fills the top third of the screen.
      const line = el.scrollTop + el.clientHeight / 3;
      let i = at.current;
      while (i < tops.length - 1 && tops[i + 1] <= line) i++;
      while (i > 0 && tops[i] > line) i--;
      if (i !== at.current) {
        at.current = i;
        setSeen(i);
        calls.current.onMonth(months[i]);
      }
      rest();
    };
    const hold = (e: TouchEvent) => {
      held = e.touches.length > 0;
      if (!held) rest();
    };
    el.addEventListener('scroll', scroll, { passive: true });
    el.addEventListener('touchstart', hold, { passive: true });
    el.addEventListener('touchend', hold, { passive: true });
    el.addEventListener('touchcancel', hold, { passive: true });
    return () => {
      clearTimeout(idle);
      el.removeEventListener('scroll', scroll);
      el.removeEventListener('touchstart', hold);
      el.removeEventListener('touchend', hold);
      el.removeEventListener('touchcancel', hold);
    };
  }, [tops, months]);

  usePinchStep(area, (scale) => {
    const step = scale > 1.3 ? 1 : scale < 0.77 ? -1 : 0;
    const next = MONTH_MODES[MONTH_MODES.indexOf(mode) + step];
    if (!step || paged || !next || next === 'list') return false;
    onMode(next);
    return true;
  });

  return (
    <div
      ref={area}
      data-month-area
      style={paged ? { height: 6 * WEEK.list.height } : undefined}
      className={`overflow-x-hidden overflow-y-auto [touch-action:pan-y] ${paged ? 'shrink-0 snap-y snap-mandatory [scrollbar-width:none]' : 'min-h-0 flex-1'}`}
    >
      <div className="relative" style={{ height }}>
        {months.map((m, i) => (
          <div key={m} data-month={m} className="absolute inset-x-0 snap-start snap-always" style={{ top: tops[i], height: (tops[i + 1] ?? height) - tops[i] }}>
            {Math.abs(i - seen) <= 2 && <Month month={m} mode={mode} selected={paged ? day : null} />}
          </div>
        ))}
      </div>
    </div>
  );
}

const Month = memo(function Month(props: { month: string; mode: MonthMode; selected: string | null }) {
  const [stayed, setStayed] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setStayed(true), STAY);
    return () => clearTimeout(timer);
  }, []);
  return stayed ? <LoadedMonth {...props} /> : <Weeks {...props} byDay={NOTHING} />;
});

function LoadedMonth(props: { month: string; mode: MonthMode; selected: string | null }) {
  return <Weeks {...props} byDay={useMonthItems(props.month).byDay} />;
}

function Weeks({ month, mode, selected, byDay }: { month: string; mode: MonthMode; selected: string | null; byDay: ReadonlyMap<string, CalItem[]> }) {
  const { weekStart, today, openDay } = usePhoneCalendar();
  const weeks = useMemo(() => monthWeeks(month, weekStart), [month, weekStart]);
  const { height, lines, line } = WEEK[mode];
  const first = weeks[0].indexOf(`${month}-01`);
  const bars = useMemo(() => {
    if (!lines) return null;
    return weeks.map((week) => {
      const items = new Map(week.flatMap((day) => byDay.get(day) ?? []).map((i) => [i.key, i]));
      return weekLines([...items.values()], week, lines);
    });
  }, [weeks, byDay, lines]);

  return (
    <section aria-label={dayText(`${month}-01`, { month: 'long', year: 'numeric' })}>
      {mode !== 'list' && (
        <div className="grid grid-cols-7" style={{ height: NAME_HEIGHT }}>
          <h3 style={{ gridColumn: `${Math.min(first, 5) + 1} / span 2` }} className={`self-end truncate pb-1 text-base font-semibold ${first > 5 ? 'pr-2 text-right' : 'pl-2'} ${monthOf(today) === month ? 'text-red-600 dark:text-red-500' : ''}`}>
            {dayText(`${month}-01`, { month: 'short' })}
          </h3>
        </div>
      )}
      {weeks.map((week, w) => (
        <div key={w} className="relative" style={{ height }}>
          <div className="grid h-full grid-cols-7">
            {week.map((day, i) => {
              if (!day) return <span key={i} />;
              const items = byDay.get(day) ?? [];
              const more = bars?.[w].more[i] ?? 0;
              const weekend = [0, 6].includes((i + weekStart) % 7);
              const isToday = day === today;
              const on = day === selected;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => openDay(day)}
                  aria-pressed={selected ? on : undefined}
                  aria-current={isToday ? 'date' : undefined}
                  aria-label={`${dayText(day, { weekday: 'long', month: 'long', day: 'numeric' })}${items.length ? `, ${tn(items.length, '{n} item', '{n} items')}` : ''}`}
                  className="flex min-w-0 flex-col items-center border-t border-separator pt-0.5 active:bg-fill"
                >
                  <span
                    className={`grid shrink-0 place-items-center rounded-full tabular-nums ${lines ? 'h-6 min-w-6 text-[13px]' : 'h-8 min-w-8 text-lg'} ${
                      isToday ? 'bg-red-600 font-semibold text-white' : on ? 'bg-label font-semibold text-page' : weekend ? 'text-muted' : ''
                    } ${on && isToday ? 'ring-2 ring-red-600/40' : ''}`}
                  >
                    {Number(day.slice(8))}
                  </span>
                  {!lines && items.length > 0 && (
                    <span className="mt-0.5 flex gap-0.5">
                      {[...new Set(items.map((x) => x.color))].slice(0, 3).map((color) => (
                        <span key={color} className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />
                      ))}
                    </span>
                  )}
                  {more > 0 && mode === 'details' && <span className="mt-auto pb-px text-[9px] leading-[13px] text-muted">+{more}</span>}
                </button>
              );
            })}
          </div>
          {bars && (
            <div aria-hidden className="pointer-events-none absolute inset-x-0 top-[27px] grid grid-cols-7" style={{ gridAutoRows: line }}>
              {bars[w].placed.map((p) => (
                <WeekBar key={p.item.key} placed={p} plain={mode === 'stacked'} />
              ))}
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
