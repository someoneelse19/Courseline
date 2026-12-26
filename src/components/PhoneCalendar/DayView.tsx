import { getLocale } from '../../i18n';
import { addDays, dateKey, weekOf } from '../../lib/calendar';
import { DAYS_BAND, dayMark } from '../Calendar/dayMark';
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
          <h1 aria-live="polite" className="border-b border-separator pb-2 text-center text-[15px] font-medium">
            {dayText(day, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
          </h1>
          <Pager key={count} className="min-h-0 flex-1" page={day} step={addDays} onPage={onDay} render={(page) => <Timeline days={[page]} scroll={scroll} />} />
        </>
      ) : (
        <Pager key={count} className="min-h-0 flex-1" page={day} step={addDays} visible={2} onPage={onDay} strips={(days) => <DaysTimeline days={days} shown={days.slice(2, 4)} scroll={scroll} />} />
      )}
    </div>
  );
}

/**
 * The seven days of the week, to go to another one; a swipe shows the week before or after. The day on screen is marked
 * as a clicked one; two days have a band behind them instead, or they would look like two clicked days.
 */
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
      render={(start) => {
        const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
        const two = shown.length > 1 ? days.filter((d) => shown.includes(d)) : [];
        return (
          <div className="px-1 pb-1.5">
            <div className="relative grid grid-cols-7">
              {two.length > 0 && <span aria-hidden data-band className={`absolute bottom-0 h-9 ${DAYS_BAND}`} style={{ left: `${(days.indexOf(two[0]) / 7) * 100}%`, width: `${(two.length / 7) * 100}%` }} />}
              {days.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onDay(d)}
                  aria-pressed={shown.includes(d)}
                  aria-current={d === today ? 'date' : undefined}
                  aria-label={dayText(d, { weekday: 'long', month: 'long', day: 'numeric' })}
                  className="relative flex flex-col items-center gap-1"
                >
                  <span className="text-[11px] font-medium uppercase text-muted">{new Date(`${d}T12:00:00`).toLocaleDateString(getLocale(), { weekday: 'narrow' })}</span>
                  <span className={`grid h-9 w-9 place-items-center rounded-full text-lg tabular-nums ${dayMark(d, today, shown.length === 1 ? day : null)}`}>{Number(d.slice(8))}</span>
                </button>
              ))}
            </div>
          </div>
        );
      }}
    />
  );
}
