import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { dayText } from './ItemViews';
import { usePhoneCalendar } from './CalendarContext';
import { monthOf, monthWeeks } from './model';

const pad = (n: number) => String(n).padStart(2, '0');

/** Every year as twelve small months; a tap opens the month. Starts at `year`. */
export function YearView({ years, year, onMonth, area }: { years: number[]; year: number; onMonth: (month: string) => void; area: RefObject<HTMLDivElement> }) {
  const { today, weekStart } = usePhoneCalendar();
  const start = useRef(year);
  useLayoutEffect(() => {
    area.current?.querySelector(`[data-year="${start.current}"]`)?.scrollIntoView?.({ block: 'start' });
  }, [area]);
  return (
    <div ref={area} className="min-h-0 flex-1 overflow-y-auto px-4 pb-20">
      {years.map((y) => (
        // Only the years near the screen are laid out: the rest keep their usual height.
        <section key={y} data-year={y} aria-label={String(y)} className="pt-2 pb-4 [contain-intrinsic-size:auto_600px] [content-visibility:auto]">
          <h2 className={`border-b border-separator pb-1 text-3xl font-bold ${String(y) === today.slice(0, 4) ? 'text-red-600 dark:text-red-500' : ''}`}>{y}</h2>
          <div className="mt-3 grid grid-cols-3 gap-x-4 gap-y-5">
            {Array.from({ length: 12 }, (_, m) => (
              <SmallMonth key={m} month={`${y}-${pad(m + 1)}`} today={today} weekStart={weekStart} onOpen={onMonth} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function SmallMonth({ month, today, weekStart, onOpen }: { month: string; today: string; weekStart: number; onOpen: (month: string) => void }) {
  const weeks = useMemo(() => monthWeeks(month, weekStart), [month, weekStart]);
  const now = monthOf(today) === month;
  return (
    <button type="button" onClick={() => onOpen(month)} aria-label={dayText(`${month}-01`, { month: 'long', year: 'numeric' })} className="self-start text-left">
      <span className={`block font-semibold ${now ? 'text-red-600 dark:text-red-500' : ''}`}>{dayText(`${month}-01`, { month: 'short' })}</span>
      <span aria-hidden className="mt-1 grid grid-cols-7 text-center text-[9px] leading-[15px] tabular-nums">
        {weeks.flat().map((day, i) => (
          <span key={i} className={day === today ? 'rounded-full bg-red-600 font-semibold text-white' : ''}>
            {day ? Number(day.slice(8)) : ''}
          </span>
        ))}
      </span>
    </button>
  );
}
