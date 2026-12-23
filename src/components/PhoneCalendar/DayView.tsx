import { getLocale } from '../../i18n';
import { addDays, dateKey, weekOf } from '../../lib/calendar';
import { usePhoneCalendar } from './CalendarContext';
import { dayText } from './ItemViews';
import { Pager } from './Pager';
import { DaysTimeline, Timeline, useSharedScroll } from './Timeline';

/**
 * One day, or two side by side: the week above, the hours below. A swipe shows the day before or after; with two, as
 * many days as it went over, so any two days in a row can be shown.
 */
export function DayView({ day, days: count, onDay }: { day: string; days: 1 | 2; onDay: (day: string) => void }) {
  const scroll = useSharedScroll();
  const from = (page: string) => Array.from({ length: count }, (_, i) => addDays(page, i));
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <WeekStrip day={day} shown={from(day)} onDay={onDay} />
      {count === 1 ? (
        <>
          <h2 aria-live="polite" className="border-b border-separator pb-2 text-center text-[15px] font-medium">
            {dayText(day, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
          </h2>
          <Pager key={count} className="min-h-0 flex-1" page={day} step={addDays} onPage={onDay} render={(page) => <Timeline days={[page]} scroll={scroll} />} />
        </>
      ) : (
        <Pager key={count} className="min-h-0 flex-1" page={day} step={addDays} visible={2} onPage={onDay} strips={(days) => <DaysTimeline days={days} shown={days.slice(2, 4)} scroll={scroll} />} />
      )}
    </div>
  );
}

/** The seven days of the week, to go to another one; a swipe shows the week before or after. */
function WeekStrip({ day, shown, onDay }: { day: string; shown: string[]; onDay: (day: string) => void }) {
  const { weekStart, today } = usePhoneCalendar();
  const week = weekOf(day, weekStart).map(dateKey);
  return (
    <Pager
      className="shrink-0"
      page={week[0]}
      step={(start, by) => addDays(start, by * 7)}
      // The same day of the week.
      onPage={(start) => onDay(addDays(start, week.indexOf(day)))}
      render={(start) => (
        <div className="grid grid-cols-7 px-1 pb-1.5">
          {Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((d) => {
            const on = shown.includes(d);
            const now = d === today;
            return (
              <button
                key={d}
                type="button"
                onClick={() => onDay(d)}
                aria-pressed={on}
                aria-current={now ? 'date' : undefined}
                aria-label={dayText(d, { weekday: 'long', month: 'long', day: 'numeric' })}
                className="flex flex-col items-center gap-1"
              >
                <span className="text-[11px] font-medium uppercase text-muted">{new Date(`${d}T12:00:00`).toLocaleDateString(getLocale(), { weekday: 'narrow' })}</span>
                <span
                  className={`grid h-9 w-9 place-items-center rounded-full text-lg tabular-nums ${
                    on ? (now ? 'bg-red-600 font-semibold text-white' : 'bg-label font-semibold text-page') : now ? 'font-semibold text-red-600 dark:text-red-500' : ''
                  }`}
                >
                  {Number(d.slice(8))}
                </span>
              </button>
            );
          })}
        </div>
      )}
    />
  );
}
