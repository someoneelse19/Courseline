import type { ReactNode } from 'react';
import { dateKey, monthGrid } from '../../lib/calendar';
import { DAYS_BAND, dayMark, TODAY_TEXT } from './dayMark';
import { dayLabel } from './pieces';

/**
 * A small month: a click on a day goes to it. Under the list of calendars, and twelve of them for the year. `clicked`:
 * the clicked day. `week`: the first day of the week on screen, which gets a band. `dimmedToo` marks the neighbouring
 * months' days as well; not in the year, where such a day has its own month.
 */
export function MiniMonth({
  year,
  month,
  weekStart,
  clicked = null,
  week = null,
  dimmedToo = false,
  onDay,
  heading,
}: {
  year: number;
  month: number;
  weekStart: number;
  clicked?: string | null;
  week?: string | null;
  dimmedToo?: boolean;
  onDay: (day: string) => void;
  heading: ReactNode;
}) {
  const days = monthGrid(year, month, weekStart);
  const weeks = Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7));
  const today = dateKey(new Date());
  return (
    <div className="text-[11px]">
      {heading}
      <div className="grid grid-cols-7 text-center">
        {days.slice(0, 7).map((d) => (
          <span key={d.getDay()} aria-hidden className="py-1 uppercase text-muted">
            {dayLabel(d, { weekday: 'narrow' })}
          </span>
        ))}
      </div>
      {weeks.map((row) => {
        const first = dateKey(row[0]);
        return (
          <div key={first} className="relative grid grid-cols-7 text-center">
            {first === week && <span aria-hidden data-band className={`absolute inset-0 ${DAYS_BAND}`} />}
            {row.map((d) => {
              const key = dateKey(d);
              const other = d.getMonth() !== month;
              const marked = dimmedToo || !other;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onDay(key)}
                  aria-label={dayLabel(d)}
                  aria-current={marked && key === today ? 'date' : undefined}
                  aria-pressed={marked && key === clicked ? true : undefined}
                  className={`relative mx-auto grid h-6 w-6 place-items-center rounded-full tabular-nums ${(marked && dayMark(key, today, clicked)) || `hover:bg-fill ${other ? 'text-faint' : ''}`}`}
                >
                  {d.getDate()}
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

/** The year as twelve small months; a month's name opens it, a day opens that day. */
export function YearView({ year, weekStart, onDay, onMonth }: { year: number; weekStart: number; onDay: (day: string) => void; onMonth: (month: number) => void }) {
  const now = new Date();
  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 content-start gap-x-8 gap-y-6 overflow-y-auto pt-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: 12 }, (_, month) => (
        <MiniMonth
          key={month}
          year={year}
          month={month}
          weekStart={weekStart}
          onDay={onDay}
          heading={
            <button
              type="button"
              onClick={() => onMonth(month)}
              className={`mb-1 rounded px-1.5 text-base font-semibold first-letter:uppercase hover:bg-fill ${year === now.getFullYear() && month === now.getMonth() ? TODAY_TEXT : ''}`}
            >
              {dayLabel(new Date(year, month, 1), { month: 'long' })}
            </button>
          }
        />
      ))}
    </div>
  );
}
