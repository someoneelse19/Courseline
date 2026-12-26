import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { getLocale, t } from '../../i18n';
import { formatClock } from '../../lib/format';
import { dateKey } from '../../lib/calendar';
import { dayBlocks, weekLines, type CalItem } from '../../lib/calendarLayout';
import { withClock } from '../../lib/systemClock';
import { dayMark } from './dayMark';
import { Bar, boxStyle, clockTime, dayLabel, itemLabel, Line, type OpenItem } from './pieces';

/** An hour's height, and a line's in the all-day part (px). */
const HOUR = 48;
const LINE = 20;
/** The hours' names, at the left of the days. */
const GUTTER = '3.5rem';

/** The time now, moving on by itself. */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/**
 * Days side by side by the hour (a week, or one day), with what lasts all day above them. Work due and notes are up
 * there too: most work is due at 23:59, where nobody would look. A double click on an hour starts an event then.
 */
export function TimeGrid({
  days,
  clicked = null,
  items,
  openKey,
  onOpen,
  onDay,
  onNew,
}: {
  days: Date[];
  /** The clicked day, marked in the week's names. */
  clicked?: string | null;
  items: readonly CalItem[];
  openKey: string | null;
  onOpen: OpenItem;
  /** A click on a day's name (the week). */
  onDay?: (day: string) => void;
  onNew: (day: string, at: DOMRect, time?: string) => void;
}) {
  const now = useNow();
  const today = dateKey(now);
  const keys = days.map(dateKey);
  const top = items.filter((i) => i.bar || i.kind !== 'event');
  const { placed } = weekLines(top, keys, Infinity);
  const topLines = Math.max(1, ...placed.map((p) => p.line + 1));
  const minutesNow = now.getHours() * 60 + now.getMinutes();
  const showsToday = keys.includes(today);

  // Opens at the working day (or just before now), not at midnight.
  const scroller = useRef<HTMLDivElement>(null);
  const first = keys[0];
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = HOUR * (showsToday ? Math.min(7.5, Math.max(0, new Date().getHours() - 1.5)) : 7.5);
  }, [first, days.length, showsToday]);

  const startAt = (key: string) => (e: MouseEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const half = Math.min(46, Math.max(0, Math.floor(((e.clientY - box.top) / HOUR) * 2)));
    onNew(key, new DOMRect(box.left, box.top + (half * HOUR) / 2, box.width, HOUR), `${String(Math.floor(half / 2)).padStart(2, '0')}:${half % 2 ? '30' : '00'}`);
  };
  const columns = { gridTemplateColumns: `${GUTTER} repeat(${days.length}, minmax(0, 1fr))` };
  const hourName = (h: number) => new Date(2023, 0, 1, h).toLocaleTimeString(getLocale(), withClock({ hour: 'numeric' }));

  return (
    <div className="flex min-h-0 flex-1 flex-col text-xs">
      {onDay && (
        <div className="grid shrink-0" style={columns}>
          <span />
          {days.map((d, i) => (
            <button key={keys[i]} type="button" onClick={() => onDay(keys[i])} aria-label={dayLabel(d)} aria-current={keys[i] === today ? 'date' : undefined} className="flex items-center justify-center gap-1.5 rounded-md py-1 hover:bg-fill">
              <span className="text-muted first-letter:uppercase">{dayLabel(d, { weekday: 'short' })}</span>
              <span className={`grid h-7 min-w-7 place-items-center rounded-full px-1 text-sm tabular-nums ${dayMark(keys[i], today, clicked)}`}>{d.getDate()}</span>
            </button>
          ))}
        </div>
      )}
      <div className="grid max-h-36 shrink-0 overflow-y-auto border-y border-separator" style={columns}>
        <span className="py-1.5 pr-2 text-right text-[11px] leading-[14px] text-muted">{t('all-day')}</span>
        <div className="relative col-start-2 -col-end-1 grid" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))`, height: topLines * LINE + 6 }}>
          {keys.map((k) => (
            <div key={k} onDoubleClick={(e) => onNew(k, e.currentTarget.getBoundingClientRect())} className="border-l border-separator" />
          ))}
          <div className="pointer-events-none absolute inset-0">
            {placed.map((p) => (
              <div
                key={p.item.key}
                className="pointer-events-auto absolute h-[18px]"
                style={{ top: p.line * LINE + 4, left: `calc(${(p.from / days.length) * 100}% + 3px)`, right: `calc(${((days.length - 1 - p.to) / days.length) * 100}% + 3px)` }}
              >
                {p.item.bar ? <Bar item={p.item} starts={p.starts} ends={p.ends} open={openKey === p.item.key} onOpen={onOpen} /> : <Line item={p.item} open={openKey === p.item.key} onOpen={onOpen} time={!onDay} />}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div ref={scroller} tabIndex={0} role="group" aria-label={t('Hours')} className="min-h-0 flex-1 overflow-y-auto">
        <div className="relative grid" style={{ ...columns, height: 24 * HOUR }}>
          <div className="relative">
            {Array.from({ length: 23 }, (_, i) => i + 1)
              .filter((h) => !showsToday || Math.abs(h * 60 - minutesNow) > 14)
              .map((h) => (
                <span key={h} className="absolute right-2 -translate-y-1/2 whitespace-nowrap text-[11px] text-muted" style={{ top: h * HOUR }}>
                  {hourName(h)}
                </span>
              ))}
            {showsToday && (
              <span className="absolute right-1 z-10 -translate-y-1/2 whitespace-nowrap rounded-full bg-red-600 px-1.5 py-px text-[10px] font-semibold tabular-nums text-white" style={{ top: (minutesNow / 60) * HOUR }}>
                {formatClock(now)}
              </span>
            )}
          </div>
          {days.map((d, i) => {
            const key = keys[i];
            const weekend = d.getDay() === 0 || d.getDay() === 6;
            return (
              <div
                key={key}
                data-day={key}
                role="group"
                aria-label={dayLabel(d)}
                onDoubleClick={startAt(key)}
                className={`relative border-l border-separator ${weekend && onDay ? 'bg-surface-2/60' : ''}`}
                style={{ backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${HOUR - 1}px, var(--ui-separator) ${HOUR - 1}px, var(--ui-separator) ${HOUR}px)` }}
              >
                {dayBlocks(items, key).map((b) => {
                  const open = openKey === b.item.key;
                  const height = ((b.bottom - b.top) / 60) * HOUR - 2;
                  const place = b.item.kind === 'event' ? b.item.event.location_name : null;
                  // A third of a week's day is too narrow for more than the name.
                  const more = height >= 34 && (!onDay || b.columns < 3);
                  return (
                    <button
                      key={b.item.key}
                      type="button"
                      data-item={b.item.key}
                      aria-label={itemLabel(b.item)}
                      onDoubleClick={(e) => e.stopPropagation()}
                      onClick={(e) => onOpen(b.item, e.currentTarget.getBoundingClientRect())}
                      className="@container absolute flex flex-col overflow-hidden rounded border-l-[3px] px-1.5 py-0.5 text-left leading-tight"
                      style={{ ...boxStyle(b.item.color, open), borderColor: b.item.color, top: (b.top / 60) * HOUR + 1, height, left: `calc(${(b.column / b.columns) * 100}% + 2px)`, width: `calc(${100 / b.columns}% - 4px)` }}
                    >
                      <span className={`w-full font-semibold ${height < 34 ? 'truncate' : more ? 'line-clamp-2' : ''}`}>{b.item.title}</span>
                      {more && (
                        <span className="w-full truncate text-[11px] opacity-80">
                          {/* A narrow day (a tablet's week) has room for "10:00" alone; the hours at the left say which half of the day. */}
                          <span className="hidden @[1.75rem]:inline @[5rem]:hidden">{formatClock(new Date(b.item.start!))}</span>
                          <span className="hidden @[5rem]:inline">{[clockTime(b.item.start!), place].filter(Boolean).join(' · ')}</span>
                        </span>
                      )}
                    </button>
                  );
                })}
                {key === today && (
                  <span aria-hidden className="pointer-events-none absolute inset-x-0 z-10 h-px bg-red-600" style={{ top: (minutesNow / 60) * HOUR }}>
                    <span className="absolute -left-1 -top-1 h-2 w-2 rounded-full bg-red-600" />
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
