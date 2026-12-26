import { useState } from 'react';
import type { Course } from '../../api/types';
import type { CalendarSources } from '../../hooks/useCalendarRange';
import { useHiddenCalendars } from '../../hooks/useHiddenCalendars';
import { t } from '../../i18n';
import { dateKey, keyDate } from '../../lib/calendar';
import { courseCalendar, NOTES_CALENDAR, showOrHideAll } from '../../lib/calendarFilter';
import { NEUTRAL_COURSE_COLOR } from '../../lib/courseColor';
import { CalendarFeedButton } from '../CalendarTools';
import { UiIcon } from '../icons';
import { buttonClass, iconButtonClass } from '../ui';
import { MiniMonth } from './MiniMonth';
import { dayLabel } from './pieces';

/**
 * The calendars there are, each ticked on or off, over a small month to go to any day. `token`: with groups, events and
 * notes. The small month is the one `shown` is in, with `clicked` and `week` marked (MiniMonth). `move` is another value
 * each time the calendar goes somewhere.
 */
export function CalendarList({
  courses,
  sources,
  token,
  shown,
  clicked,
  week,
  move,
  weekStart,
  showDone,
  onShowDone,
  onDay,
}: {
  courses: Course[];
  sources: CalendarSources;
  token: boolean;
  shown: string;
  clicked: string | null;
  week: string | null;
  move: string;
  weekStart: number;
  /** Whether work handed in shows. */
  showDone: boolean;
  onShowDone: (show: boolean) => void;
  onDay: (day: string) => void;
}) {
  const [hidden, setHidden] = useHiddenCalendars();
  const codes = [...courses.map((c) => courseCalendar(c.id)), ...(token ? [...sources.groups.map((g) => `group_${g.id}`), ...(sources.userId != null ? [`user_${sources.userId}`] : []), NOTES_CALENDAR] : [])];
  const { some, next: allOrNone } = showOrHideAll(codes, hidden);
  const toggle = (code: string) => {
    const next = new Set(hidden);
    if (!next.delete(code)) next.add(code);
    setHidden(next);
  };
  const row = (code: string, name: string, color: string) => {
    const on = !hidden.has(code);
    return (
      <li key={code}>
        <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-fill has-focus-visible:outline-2 has-focus-visible:outline-accent-500">
          <input type="checkbox" checked={on} onChange={() => toggle(code)} className="sr-only" />
          <span aria-hidden className="grid h-3.5 w-3.5 shrink-0 place-items-center rounded border-[1.5px] text-white" style={{ borderColor: color, backgroundColor: on ? color : 'transparent' }}>
            {on && <UiIcon name="check" className="h-2.5 w-2.5 stroke-[4]" />}
          </span>
          <span className="truncate">{name}</span>
        </label>
      </li>
    );
  };
  const group = (title: string, rows: React.ReactNode) => (
    <section aria-label={title}>
      <h3 className="px-2 pb-1 text-xs font-semibold text-muted">{title}</h3>
      <ul>{rows}</ul>
    </section>
  );

  // The small month can be turned on its own, until the calendar moves. Not with an effect: the small month would then
  // turn a moment after the week does.
  const [turned, setTurned] = useState({ move, to: shown });
  const at = keyDate(turned.move === move ? turned.to : shown);
  const turn = (n: number) => setTurned({ move, to: dateKey(new Date(at.getFullYear(), at.getMonth() + n, 1)) });

  return (
    <aside aria-label={t('Calendars')} className="flex w-52 shrink-0 flex-col border-r border-separator">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
        {group(t('Courses'), courses.map((c) => row(courseCalendar(c.id), sources.names.get(c.id) ?? '', sources.colorOf(c.id))))}
        {token && sources.groups.length > 0 && group(t('Groups'), sources.groups.map((g) => row(`group_${g.id}`, g.name, g.course_id != null ? sources.colorOf(g.course_id) : NEUTRAL_COURSE_COLOR)))}
        {token && group(t('Personal'), [sources.userId != null && row(`user_${sources.userId}`, t('My events'), NEUTRAL_COURSE_COLOR), row(NOTES_CALENDAR, t('Notes'), NEUTRAL_COURSE_COLOR)])}
        <label className="flex cursor-pointer items-center gap-2 px-2 text-sm">
          <input type="checkbox" checked={showDone} onChange={(e) => onShowDone(e.target.checked)} />
          {t('Show submitted work')}
        </label>
        <div className="flex flex-wrap gap-2 px-2">
          <button type="button" onClick={() => setHidden(allOrNone)} className={buttonClass('secondary', 'xs')}>
            {some ? t('Show all') : t('Hide all')}
          </button>
          {token && <CalendarFeedButton />}
        </div>
      </div>
      <div className="border-t border-separator p-3">
        <MiniMonth
          year={at.getFullYear()}
          month={at.getMonth()}
          weekStart={weekStart}
          clicked={clicked}
          week={week}
          dimmedToo
          onDay={onDay}
          heading={
            <div className="mb-1 flex items-center">
              <span className="mr-auto px-1.5 text-xs font-semibold first-letter:uppercase">{dayLabel(at, { month: 'long', year: 'numeric' })}</span>
              <button type="button" onClick={() => turn(-1)} aria-label={t('Small calendar: previous month')} className={iconButtonClass('sm')}>
                <UiIcon name="chevronLeft" className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => turn(1)} aria-label={t('Small calendar: next month')} className={iconButtonClass('sm')}>
                <UiIcon name="chevronRight" className="h-3.5 w-3.5" />
              </button>
            </div>
          }
        />
      </div>
    </aside>
  );
}
