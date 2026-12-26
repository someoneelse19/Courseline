import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { Course } from '../../api/types';
import { useAuth } from '../../context/AuthContext';
import { useCalendarRefresh, useCalendarSources } from '../../hooks/useCalendarRange';
import { useHiddenCalendars } from '../../hooks/useHiddenCalendars';
import { getLanguage, t, tc } from '../../i18n';
import { dateKey } from '../../lib/calendar';
import type { CalItem } from '../../lib/calendarLayout';
import { weekStartDay } from '../../lib/systemClock';
import { UiIcon, type UiIconName } from '../icons';
import { barButton } from '../Sheet';
import { ErrorMessage } from '../ui';
import { BackButton, Bar, ViewMenu } from './Bar';
import { CalendarContext, useMonthItems, type PhoneCalendarValue } from './CalendarContext';
import { CalendarsSheet, InboxSheet } from './CalendarSheets';
import { DayView } from './DayView';
import { DetailView } from './DetailView';
import { EventSheet } from './EventSheet';
import { dayText } from './ItemViews';
import { DayItemsList, ListView } from './ListView';
import { addMonths, dayIn, monthOf } from './model';
import { MonthView, WeekdayNames } from './MonthView';
import { loadOptions, saveOptions, type CalendarOptions, type DayMode, type MonthMode } from './options';
import { SearchView } from './SearchView';
import { YearView } from './YearView';

// The calendar on a phone, after the iPhone's own: years, months and days one inside another, edge to edge, with one
// bar above and one below. Where the student is stands in the address (?view, ?date, ?open, ?q), so Back goes out one
// step at a time and a reload keeps the place. Wider screens have the views in CalendarPage.

/** The calendar goes this many years back and ahead. */
const YEARS = 5;
const VIEWS = ['year', 'month', 'day', 'search'] as const;
type View = (typeof VIEWS)[number];

interface Place {
  view: View;
  date: string;
  open?: string;
  q?: string;
}

const monthModes = (): { value: MonthMode; label: string; icon: UiIconName }[] => [
  { value: 'compact', label: t('Compact'), icon: 'viewCompact' },
  { value: 'details', label: t('Details'), icon: 'viewDetails' },
  { value: 'list', label: t('List'), icon: 'listBullet' },
];
const dayModes = (): { value: DayMode; label: string; icon: UiIconName }[] => [
  { value: 'single', label: t('One day'), icon: 'viewDay' },
  { value: 'multi', label: t('Two days'), icon: 'viewDays' },
  { value: 'list', label: t('List'), icon: 'listBullet' },
];

/** The place in the address, and going to another one. */
function usePlace(today: string) {
  const { search, state } = useLocation();
  const navigate = useNavigate();
  const place = useMemo<Place>(() => {
    const params = new URLSearchParams(search);
    const view = params.get('view') as View;
    const date = params.get('date') ?? '';
    const known = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(new Date(`${date}T12:00:00`).getTime());
    return { view: VIEWS.includes(view) ? view : 'month', date: known ? date : today, open: params.get('open') ?? undefined, q: params.get('q') ?? undefined };
  }, [search, today]);
  const go = (next: Partial<Place>, how: 'push' | 'replace') => {
    const to = { ...place, open: undefined, q: undefined, ...next };
    const params = new URLSearchParams({ view: to.view, date: to.date });
    if (to.open) params.set('open', to.open);
    if (to.q !== undefined) params.set('q', to.q);
    navigate({ search: `?${params}` }, { replace: how === 'replace', state: how === 'replace' ? state : { from: place.view, date: place.date } });
  };
  const from = state as { from?: View; date?: string } | null;
  /** One step out: back in history when that leads to `to` (and to this month), else over the current place. */
  const out = (to: View) => (from?.from === to && (place.view !== 'day' || monthOf(from.date ?? '') === monthOf(place.date)) ? navigate(-1) : go({ view: to }, 'replace'));
  /** From an item's own screen to where it was opened. */
  const close = () => (from?.from ? navigate(-1) : go({}, 'replace'));
  return { place, go, out, close };
}

export function PhoneCalendar({ courses }: { courses: Course[] }) {
  const { source, user } = useAuth();
  const token = source === 'token';
  const sources = useCalendarSources(courses);
  const [hidden, setHidden] = useHiddenCalendars();
  const [options, setOptions] = useState(loadOptions);
  const change = (next: Partial<CalendarOptions>) =>
    setOptions((o) => {
      const all = { ...o, ...next };
      saveOptions(all);
      return all;
    });
  const today = dateKey(new Date());
  const { place, go, out, close } = usePlace(today);
  const navigate = useNavigate();
  const refresh = useCalendarRefresh();
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [sheet, setSheet] = useState<'calendars' | 'inbox' | { day: string; minute?: number; item?: CalItem } | null>(null);
  const weekStart = weekStartDay(getLanguage() === 'es' ? 1 : 0);
  const months = useMemo(() => Array.from({ length: YEARS * 24 + 1 }, (_, i) => addMonths(monthOf(today), i - YEARS * 12)), [today]);
  const years = useMemo(() => [...new Set(months.map((m) => Number(m.slice(0, 4))))], [months]);

  const openDay = (day: string) => (place.view === 'month' && options.month === 'list' ? go({ date: day }, 'replace') : go({ view: 'day', date: day }, 'push'));
  const openItem = (item: CalItem) => {
    setSheet(null);
    if (item.kind === 'work') navigate(`/courses/${item.work.course_id}/assignments/${item.work.id}`);
    else go({ date: item.days[0] ?? place.date, open: item.key, q: place.q }, 'push');
  };
  // The same functions for as long as the calendar is open: the months would all be drawn again otherwise.
  const latest = useRef({ openDay, openItem });
  latest.current = { openDay, openItem };
  const value = useMemo<PhoneCalendarValue>(
    () => ({
      sources,
      hidden,
      showDone: options.done,
      weekStart,
      today,
      open: (item) => latest.current.openItem(item),
      openDay: (day) => latest.current.openDay(day),
      add: token && sources.userId != null ? (day, minute) => setSheet({ day, minute }) : undefined,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sources.names, sources.contexts, sources.groups, sources.eventColor, sources.colorOf, hidden, options.done, weekStart, today, token],
  );
  // Leaving a screen closes what was open over it.
  useEffect(() => setMenu(null), [place.view, place.open]);

  return (
    <CalendarContext.Provider value={value}>
      {/* The height: turned sideways while an event is being written, the page around it is no longer the phone's. */}
      <div className="flex min-h-0 flex-1 flex-col md:h-[calc(100dvh-6.5rem)] md:flex-none">
        {place.open ? (
          <DetailView itemKey={place.open} day={place.date} back={t('Back')} onBack={close} onEdit={(item) => setSheet({ day: place.date, item })} />
        ) : place.view === 'search' ? (
          <SearchView query={place.q ?? ''} onQuery={(q) => go({ q }, 'replace')} onClose={() => out('month')} />
        ) : (
          <Views place={place} go={go} out={out} options={options} change={change} months={months} years={years} menu={menu} setMenu={setMenu} onSheet={setSheet} canAdd={!!value.add} />
        )}
      </div>
      {sheet === 'calendars' && <CalendarsSheet token={token} onHidden={setHidden} onShowDone={(done) => change({ done })} onClose={() => setSheet(null)} />}
      {sheet === 'inbox' && <InboxSheet token={token} onChange={refresh} onClose={() => setSheet(null)} />}
      {sheet && typeof sheet === 'object' && user && (
        <AddOrEdit
          courses={courses}
          userId={user.id}
          {...sheet}
          onClose={() => setSheet(null)}
          onSaved={() => {
            setSheet(null);
            refresh();
          }}
        />
      )}
    </CalendarContext.Provider>
  );
}

function AddOrEdit({ item, day, ...rest }: { item?: CalItem; day: string; minute?: number; courses: Course[]; userId: number; onClose: () => void; onSaved: () => void }) {
  const { notes } = useMonthItems(monthOf(day));
  return <EventSheet {...rest} day={day} notes={notes !== null} event={item?.kind === 'event' ? item.event : undefined} note={item?.kind === 'note' ? item.note : undefined} />;
}

/** The year, the months and the day, with the bars they share. */
function Views({
  place,
  go,
  out,
  options,
  change,
  months,
  years,
  menu,
  setMenu,
  onSheet,
  canAdd,
}: {
  place: Place;
  go: (next: Partial<Place>, how: 'push' | 'replace') => void;
  out: (to: View) => void;
  options: CalendarOptions;
  change: (next: Partial<CalendarOptions>) => void;
  months: string[];
  years: number[];
  /** The button its menu of views is open from. */
  menu: HTMLElement | null;
  setMenu: (from: HTMLElement | null) => void;
  onSheet: (sheet: 'calendars' | 'inbox' | { day: string }) => void;
  canAdd: boolean;
}) {
  const today = dateKey(new Date());
  const { view, date } = place;
  const [seen, setSeen] = useState(monthOf(date));
  const month = view === 'month' ? seen : monthOf(date);
  const yearArea = useRef<HTMLDivElement>(null);
  const shown = useMonthItems(monthOf(date));
  const failed = view === 'year' ? undefined : (shown.error ?? shown.eventsError);

  const goToday = () => {
    if (view === 'year') yearArea.current?.querySelector(`[data-year="${today.slice(0, 4)}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    // Already there: the months say so by moving to it, even if they were scrolled within it.
    else go({ date: today }, 'replace');
  };
  const viewIcon = view === 'day' ? dayModes().find((m) => m.value === options.day)!.icon : monthModes().find((m) => m.value === options.month)!.icon;

  return (
    <>
      <Bar
        left={
          view === 'month' ? (
            <BackButton label={month.slice(0, 4)} onClick={() => go({ view: 'year', date: dayIn(month, today) }, 'push')} />
          ) : (
            view === 'day' && <BackButton label={dayText(date, { month: 'long' })} onClick={() => out('month')} />
          )
        }
      >
        {view !== 'year' && (
          <button type="button" aria-haspopup="menu" aria-expanded={!!menu} aria-label={tc('View', 'noun')} title={tc('View', 'noun')} onClick={(e) => setMenu(e.currentTarget)} className={barButton}>
            <UiIcon name={viewIcon} className="h-5 w-5" />
          </button>
        )}
        <button type="button" aria-label={t('Search the calendar')} title={t('Search the calendar')} onClick={() => go({ view: 'search', q: '' }, 'push')} className={barButton}>
          <UiIcon name="search" className="h-[18px] w-[18px]" />
        </button>
        {canAdd && (
          <button type="button" aria-label={t('New event')} title={t('New event')} onClick={() => onSheet({ day: view === 'month' && monthOf(date) !== month ? dayIn(month, today) : date })} className={barButton}>
            <UiIcon name="plus" className="h-5 w-5" />
          </button>
        )}
        {menu && view === 'month' && <ViewMenu at={menu} label={tc('View', 'noun')} options={monthModes()} value={options.month} onPick={(m) => change({ month: m })} onClose={() => setMenu(null)} />}
        {menu && view === 'day' && <ViewMenu at={menu} label={tc('View', 'noun')} options={dayModes()} value={options.day} onPick={(d) => change({ day: d })} onClose={() => setMenu(null)} />}
      </Bar>
      {failed && (
        <div className="px-4 pb-2">
          <ErrorMessage error={failed} onRetry={shown.error ? shown.refetch : shown.refetchEvents} />
        </div>
      )}

      {/* The other views have their title in sight. */}
      {(view === 'year' || (view === 'day' && options.day === 'list')) && <h1 className="sr-only">{t('Calendar')}</h1>}
      {view === 'year' && <YearView area={yearArea} years={years} year={Number(date.slice(0, 4))} onMonth={(m) => go({ view: 'month', date: dayIn(m, today) }, 'push')} />}
      {view === 'month' && (
        <>
          <h1 className="shrink-0 px-4 pb-1 text-[28px] leading-tight font-bold">{dayText(`${month}-01`, { month: 'long' })}</h1>
          <WeekdayNames className="shrink-0 border-b border-separator pb-1" />
          <MonthView months={months} day={date} mode={options.month} onMode={(m) => change({ month: m })} onMonth={setSeen} onRest={(m) => m !== monthOf(date) && go({ date: dayIn(m, today) }, 'replace')} />
          {options.month === 'list' && (
            <div className="min-h-0 flex-1 overflow-y-auto border-t border-separator pb-20">
              <DayItemsList day={date} />
            </div>
          )}
        </>
      )}
      {view === 'day' &&
        (options.day === 'list' ? (
          <ListView day={date} onDay={(d) => go({ date: d }, 'replace')} />
        ) : (
          <DayView day={date} days={options.day === 'multi' ? 2 : 1} onDay={(d) => go({ date: d }, 'replace')} />
        ))}

      <div className="flex h-[calc(3rem+var(--safe-bottom))] shrink-0 items-start justify-between border-t border-separator bg-page px-3 pt-1.5">
        <button type="button" onClick={goToday} className="h-9 rounded-full bg-fill px-4 font-medium active:bg-fill-strong">
          {t('Today')}
        </button>
        <div className="flex gap-2">
          <button type="button" aria-label={t('Calendars')} title={t('Calendars')} onClick={() => onSheet('calendars')} className={barButton}>
            <UiIcon name="checklist" className="h-5 w-5" />
          </button>
          <button type="button" aria-label={t('Undated and sign-ups')} title={t('Undated and sign-ups')} onClick={() => onSheet('inbox')} className={barButton}>
            <UiIcon name="tray" className="h-5 w-5" />
          </button>
        </div>
      </div>
    </>
  );
}
