import { useLayoutEffect, useRef, useState } from 'react';
import { t } from '../../i18n';
import { dateKey } from '../../lib/calendar';
import { weekLines, type CalItem } from '../../lib/calendarLayout';
import { dayMark } from './dayMark';
import { Bar, dayLabel, Line, lineIsCut, type OpenItem } from './pieces';

/** The height of one line of a day, with its gap, and of the row the day's number is in (px). */
const LINE = 20;
const TOP = 28;

/** How many lines fit in a week, from the height the month has, and how wide a day's line is (0: not known). */
function useLines(weeks: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState(4);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      setLines(Math.max(1, Math.floor((el.clientHeight / weeks - TOP - 2) / LINE)));
      setWidth(el.clientWidth / 7 - 7);
    };
    const sizes = new ResizeObserver(measure);
    sizes.observe(el);
    measure();
    return () => sizes.disconnect();
  }, [weeks]);
  return { ref, lines, width };
}

/**
 * A month in weeks, filling the height it is given. A day shows what fits, a long name on two lines where
 * there is room to spare, then "3 more", which opens the day, as does its number. A click marks a day (`onClick`); a double click on it starts an event.
 */
export function MonthView({
  days,
  month,
  items,
  clicked,
  openKey,
  onClick,
  onOpen,
  onDay,
  onNew,
}: {
  days: Date[];
  /** 0 to 11: the other months' days are dimmed. */
  month: number;
  items: readonly CalItem[];
  /** The clicked day, if there is one. */
  clicked: string | null;
  openKey: string | null;
  onClick: (day: string) => void;
  onOpen: OpenItem;
  onDay: (day: string) => void;
  onNew: (day: string, at: DOMRect) => void;
}) {
  const weeks = Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7));
  const { ref, lines, width } = useLines(weeks.length);
  const today = dateKey(new Date());
  const weekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div aria-hidden className="grid shrink-0 grid-cols-7 border-b border-separator text-right text-xs text-muted">
        {weeks[0].map((d) => (
          <div key={d.getDay()} className="truncate px-2 pb-1.5 first-letter:uppercase">
            {dayLabel(d, { weekday: 'short' })}
          </div>
        ))}
      </div>
      <div ref={ref} className="flex min-h-0 flex-1 flex-col">
        {weeks.map((week) => {
          const keys = week.map(dateKey);
          const { placed, more } = weekLines(items, keys, lines, (item) => lineIsCut(item, width));
          return (
            <div key={keys[0]} className="relative grid min-h-0 flex-1 grid-cols-7 border-b border-separator last:border-b-0">
              {week.map((d, i) => {
                const key = keys[i];
                const other = d.getMonth() !== month;
                const count = placed.filter((p) => p.from <= i && i <= p.to).length + more[i];
                return (
                  <div
                    key={key}
                    data-day={key}
                    onClick={() => onClick(key)}
                    onDoubleClick={(e) => onNew(key, e.currentTarget.getBoundingClientRect())}
                    className={`min-w-0 ${i < 6 ? 'border-r border-separator' : ''} ${clicked === key ? 'bg-fill' : weekend(d) ? 'bg-surface-2/60' : ''}`}
                  >
                    <div className="flex h-7 items-center justify-end px-1">
                      <button
                        type="button"
                        onClick={() => onDay(key)}
                        aria-current={key === today ? 'date' : undefined}
                        aria-label={`${dayLabel(d)}${count ? `, ${count === 1 ? t('1 item') : t('{n} items', { n: count })}` : ''}`}
                        className={`grid h-6 min-w-6 place-items-center whitespace-nowrap rounded-full px-1 text-xs tabular-nums ${
                          dayMark(key, today, clicked) || `hover:bg-fill ${other ? 'text-faint' : ''}`
                        }`}
                      >
                        {d.getDate() === 1 && key !== today ? dayLabel(d, { month: 'short', day: 'numeric' }) : d.getDate()}
                      </button>
                    </div>
                  </div>
                );
              })}
              {/* The items lie over the days; between them, a click reaches the day. */}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 top-7">
                {placed.map((p) => (
                  <div
                    key={p.item.key}
                    className={`pointer-events-auto absolute ${p.tall ? 'h-[38px]' : 'h-[18px]'} ${p.item.bar ? '' : week[p.from].getMonth() !== month ? 'opacity-50' : ''}`}
                    style={{ top: p.line * LINE, left: `calc(${(p.from / 7) * 100}% + ${p.starts ? 3 : 0}px)`, right: `calc(${((6 - p.to) / 7) * 100}% + ${p.ends ? 4 : 1}px)` }}
                  >
                    {p.item.bar ? <Bar item={p.item} starts={p.starts} ends={p.ends} open={openKey === p.item.key} onOpen={onOpen} /> : <Line item={p.item} tall={p.tall} open={openKey === p.item.key} onOpen={onOpen} />}
                  </div>
                ))}
                {more.map(
                  (n, i) =>
                    n > 0 && (
                      <button
                        key={keys[i]}
                        type="button"
                        onClick={() => onDay(keys[i])}
                        className="pointer-events-auto absolute h-[18px] truncate rounded px-1 text-left text-[11px] leading-[18px] text-muted hover:bg-fill hover:text-label"
                        style={{ top: (lines - 1) * LINE, left: `calc(${(i / 7) * 100}% + 3px)`, right: `calc(${((6 - i) / 7) * 100}% + 4px)` }}
                      >
                        {t('{n} more', { n })}
                      </button>
                    ),
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
