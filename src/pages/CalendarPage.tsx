import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import type { Course } from '../api/types';
import { CalendarList, ItemDetails, MonthView, NewItem, Popover, SearchResults, TimeGrid, UndatedCard, useTyped, YearView, type OpenItem } from '../components/Calendar';
import { SignupSlotsCard } from '../components/CalendarTools';
import { UiIcon } from '../components/icons';
import { PhoneCalendar } from '../components/PhoneCalendar';
import { useShowDone } from '../components/PhoneCalendar/options';
import { NoCourses } from '../components/NoCourses';
import { SearchField } from '../components/SearchField';
import { buttonClass, cardClass, ErrorMessage, iconButtonClass, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useKept } from '../context/TrailContext';
import { useCalendarRange, useCalendarRefresh, useCalendarSources } from '../hooks/useCalendarRange';
import { useVisibleCourses } from '../hooks/useCanvasData';
import { useHiddenCalendars } from '../hooks/useHiddenCalendars';
import { useEscape } from '../hooks/useEscape';
import { useMedia, usePhone } from '../hooks/usePhone';
import { useNoBrowserSwipe } from '../hooks/useSwipe';
import { useWeekSwipe } from '../hooks/useWeekSwipe';
import { getLanguage, getLocale, t, tc } from '../i18n';
import { addDays, CALENDAR_VIEWS, dateKey, gridRange, keyDate, monthGrid, weekOf, type CalendarView } from '../lib/calendar';
import { calendarListShown, showCalendarList } from '../lib/calendarFilter';
import { calItems } from '../lib/calendarLayout';
import { clickedDay, namingDay, newEventDay, openingDay, placeDay } from '../lib/calendarPlace';
import { weekStartDay } from '../lib/systemClock';
import { Segmented } from '../components/Segmented';

// The calendar, arranged as Apple's: Day, Week, Month and Year, the calendars to tick on and off at the left, and an
// item's details beside it when clicked. The view and the day are in the address, so going back returns to them.

export function CalendarPage() {
  const courses = useVisibleCourses();
  const { phone, onInput } = useCalendarLayout();
  const [params] = useSearchParams();
  // From the page's first moment, and through an error: a swipe made before the week is there must not leave the page.
  useNoBrowserSwipe(!phone && params.get('view') === 'week');

  // Layout gives the phone's calendar no padding (fullBleed); a card in its place has a page's.
  const card = phone ? 'p-4' : undefined;
  if (courses.error) return <div className={card}><ErrorMessage error={courses.error} onRetry={courses.refetch} /></div>;
  if (!courses.data) return <Spinner />;
  if (courses.data.length === 0) return <div className={card}><NoCourses /></div>;
  return (
    // What is typed in a sheet or a popover drawn over the page comes through here too: React passes it up its own tree.
    <div className="contents" onInput={onInput}>
      {phone ? <PhoneCalendar courses={courses.data} /> : <Calendar courses={courses.data} />}
    </div>
  );
}

/**
 * Which calendar to show, the phone's or the desktop's. Turning a phone changes it, but not while something is typed in
 * a form: that one stays until the form is saved or closed.
 */
function useCalendarLayout() {
  const narrow = usePhone();
  const [phone, setPhone] = useState(narrow);
  const { onInput, typed } = useTyped();
  useLayoutEffect(() => {
    if (narrow === phone) return;
    if (!typed()) return setPhone(narrow);
    const gone = new MutationObserver(() => !typed() && setPhone(narrow));
    gone.observe(document.body, { childList: true, subtree: true });
    return () => gone.disconnect();
  }, [narrow, phone, typed]);
  return { phone, onInput };
}

/** Room for the day's side panel (Tailwind's `lg`), where details open instead of in a popover. */
const wide = () => typeof matchMedia !== 'function' || matchMedia('(min-width: 64rem)').matches;

/** No room for the list of calendars beside a week: its days would be too narrow to read. */
const CRAMPED = '(max-width: 59.99rem)';

/** An upright tablet: the search is an icon in the top row until it is used, not a row of its own. */
const TABLET = '(min-width: 48rem) and (max-width: 63.99rem)';

function Calendar({ courses }: { courses: Course[] }) {
  const { source } = useAuth();
  const token = source === 'token';
  const [params, setParams] = useSearchParams();
  const todayKey = dateKey(new Date());
  const askedView = params.get('view') as CalendarView | null;
  const view: CalendarView = askedView && CALENDAR_VIEWS.includes(askedView) ? askedView : 'month';
  const date = placeDay(params.get('date'), todayKey);
  // The computer's first weekday; if the browser can't tell, Spanish starts on Monday and the rest on Sunday.
  const weekStart = weekStartDay(getLanguage() === 'es' ? 1 : 0);
  const { state, key: move } = useLocation();
  const clicked = clickedDay(state, view, date, weekStart);
  const place = { date, clicked, today: todayKey, weekStart };

  // `over`: opened during a search, so in a popover also where there is a side panel, and there it stays.
  const [open, setOpen] = useState<{ key: string; at: DOMRect; over: boolean } | null>(null);
  const [adding, setAdding] = useState<{ day: string; time?: string; at: DOMRect } | null>(null);
  const cramped = useMedia(CRAMPED);
  const [docked, setDocked] = useState(calendarListShown);
  const [over, setOver] = useState(false); // cramped: it lies over the calendar, and starts closed on every visit
  const list = cramped ? over : docked;
  useEscape(() => setOver(false), cramped && over);
  const [query, setQuery] = useKept('search', '');
  const searching = !!query.trim();
  const tablet = useMedia(TABLET);
  const [asking, setAsking] = useState(false); // the search field is in use
  const showField = !tablet || asking || searching;
  const searchBox = useRef<HTMLDivElement>(null);
  const backToIcon = useRef(false);
  useEscape(() => {
    backToIcon.current = tablet && !!searchBox.current?.contains(document.activeElement);
    setQuery('');
    if (tablet) setAsking(false);
  }, searching || (tablet && asking));

  // An event being edited in the day's side panel is not left without asking (the popover sees to its own).
  const panelBox = useRef<HTMLElement>(null);
  const panel = useTyped(panelBox);
  const leavePanel = panel.leave;

  const put = (v: CalendarView, day: string, click: string | null) =>
    setParams({ ...(v !== 'month' ? { view: v } : {}), ...(day !== todayKey ? { date: day } : {}) }, { replace: true, state: click && { clicked: click } });
  /** Goes to a view and a day. `click`: the clicked day from then on; a swipe, an arrow or Today leaves none. */
  const go = (v: CalendarView, day: string, click: string | null = null) =>
    leavePanel(() => {
      setOpen(null);
      put(v, day, click);
    });

  const at = keyDate(namingDay(view, date, weekStart));
  const [year, month] = [at.getFullYear(), at.getMonth()];
  // Every view asks for the whole month on screen, which has the day's week in it: changing view loads nothing.
  const range = gridRange(year, month, weekStart);
  const sources = useCalendarSources(courses);
  const data = useCalendarRange(sources, range.start, range.end);
  const refresh = useCalendarRefresh();
  const [hidden] = useHiddenCalendars();
  const [showDone, setShowDone] = useShowDone();
  const items = useMemo(() => calItems(data.items, hidden, showDone), [data.items, hidden, showDone]);
  const courseIds = useMemo(() => courses.map((c) => c.id), [courses]);

  const step = (n: number) => {
    if (view === 'day' || view === 'week') return go(view, addDays(date, n * (view === 'week' ? 7 : 1)));
    // The same month as today opens on today, another on its first day.
    const to = view === 'year' ? new Date(year + n, month, 1) : new Date(year, month + n, 1);
    go(view, dateKey(to).slice(0, 7) === todayKey.slice(0, 7) ? todayKey : dateKey(to));
  };
  const weekBox = useRef<HTMLElement>(null);
  const weekSlide = useRef<HTMLDivElement>(null);
  // Off while an error stands in the calendar's place, so that it starts anew on the calendar that comes back.
  useWeekSwipe(weekBox, weekSlide, step, view === 'week' && !data.error);

  const [before, after] = {
    day: [t('Previous day'), t('Next day')],
    week: [t('Previous week'), t('Next week')],
    month: [t('Previous month'), t('Next month')],
    year: [t('Previous year'), t('Next year')],
  }[view];

  const shown = open ? items.find((i) => i.key === open.key) : undefined;
  const openItem: OpenItem = (item, rect) => {
    leavePanel(() => setOpen((o) => (o?.key === item.key ? null : { key: item.key, at: rect, over: searching })));
  };
  /** One that a search found: the calendar goes to its day, and its details open beside the result. */
  const openFound: OpenItem = (item, rect) =>
    leavePanel(() => {
      put(view === 'year' ? 'day' : view, item.days[0], item.days[0]);
      setOpen({ key: item.key, at: rect, over: true });
    });
  const add = token && sources.userId != null ? (day: string, rect: DOMRect, time?: string) => setAdding({ day, time, at: rect }) : () => undefined;
  const beside = view === 'day' && wide() && !searching && !open?.over;
  /** The results take the side panel's place: what is open there closes first, asking about what is typed in it. */
  const search = (text: string) => {
    if (!open || !beside || !text.trim()) return setQuery(text);
    leavePanel(() => {
      setOpen(null);
      setQuery(text);
    });
  };
  const details = shown && <ItemDetails item={shown} courses={courses} sources={sources} cancels={data.cancels} unread={data.unread} onClose={() => setOpen(null)} />;

  // The month's name bold and the rest lighter, in the language's own order.
  const title = new Intl.DateTimeFormat(getLocale(), view === 'year' ? { year: 'numeric' } : { ...(view === 'day' ? { day: 'numeric' } : {}), month: 'long', year: 'numeric' }).formatToParts(at);

  if (data.error) return <ErrorMessage error={data.error} onRetry={data.refetch} />;

  return (
    <div className="space-y-6">
      <section ref={weekBox} aria-label={t('Calendar')} className={`${cardClass} relative isolate flex h-[calc(100dvh-6.5rem)] min-h-[34rem] overflow-hidden`}>
        {list && (
          // Over the calendar, it starts under the row with its button and the search.
          <div className={cramped ? 'absolute bottom-0 left-0 top-15 z-30 pointer-coarse:top-17 hidden rounded-tr-lg border-t border-separator bg-surface shadow-xl md:flex' : 'hidden md:flex'}>
            <CalendarList courses={courses} sources={sources} token={token} shown={dateKey(at)} clicked={view === 'day' ? date : clicked} week={view === 'week' ? dateKey(weekOf(date, weekStart)[0]) : null} move={move} weekStart={weekStart} showDone={showDone} onShowDone={setShowDone} onDay={(day) => go(view, day, day)} />
          </div>
        )}
        <div className="@container flex min-w-0 flex-1 flex-col">
          <div className={`flex items-center gap-2 p-3 ${tablet ? 'min-h-15 pointer-coarse:min-h-17' : 'flex-wrap'}`}>
            <div className={`flex items-center gap-1 ${tablet && showField ? '' : 'flex-1'}`}>
              <span className="hidden md:block">
                <button
                  type="button"
                  aria-pressed={list}
                  aria-label={t('Calendars')}
                  title={t('Calendars')}
                  onClick={() => {
                    if (cramped) return setOver(!over);
                    showCalendarList(!list);
                    setDocked(!list);
                  }}
                  className={iconButtonClass()}
                >
                  <UiIcon name="listBullet" />
                </button>
              </span>
              {token && sources.userId != null && (
                <button type="button" aria-label={t('New event')} title={t('New event')} onClick={(e) => add(newEventDay(view, place), e.currentTarget.getBoundingClientRect())} className={iconButtonClass()}>
                  <UiIcon name="plus" />
                </button>
              )}
            </div>
            <Segmented
              label={tc('View', 'noun')}
              value={view}
              onChange={(v) => go(v, openingDay(view, v, place), clicked)}
              options={[
                { value: 'day', label: t('Day') },
                { value: 'week', label: t('Week') },
                { value: 'month', label: t('Month') },
                { value: 'year', label: t('Year') },
              ]}
            />
            {/* Beside the views where there is room, else under them: its words are never cut. On a tablet, an icon that opens it. */}
            {showField ? (
              <div ref={searchBox} className={tablet ? 'flex min-w-0 flex-1 justify-end' : 'flex w-full justify-end @2xl:w-auto @2xl:flex-1'}>
                <SearchField
                  label={t('Search the calendar')}
                  short={tablet ? t('Search') : undefined}
                  value={query}
                  onChange={search}
                  autoFocus={asking}
                  onFocus={() => setAsking(true)}
                  onBlur={() => {
                    if (searching) return;
                    setQuery('');
                    setAsking(false);
                  }}
                  className={tablet ? 'w-full max-w-60' : 'w-full @2xl:max-w-60'}
                />
              </div>
            ) : (
              <button type="button" autoFocus={backToIcon.current} aria-label={t('Search the calendar')} title={t('Search the calendar')} onClick={() => { backToIcon.current = false; setAsking(true); }} className={iconButtonClass()}>
                <UiIcon name="search" />
              </button>
            )}
          </div>
          {/* The results lie over the calendar under the title's line, or stand beside both (SearchResults). */}
          <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] @3xl:grid-cols-[minmax(0,1fr)_auto]">
            <div className="col-start-1 row-start-1 flex items-center gap-1 px-4 pb-2">
              <div className="mr-auto min-w-0">
                <h1 className="truncate text-2xl font-bold tracking-tight first-letter:uppercase">
                  {title.map((p, i) => (
                    <span key={i} className={p.type === 'year' && view !== 'year' ? 'font-normal' : ''}>
                      {p.value}
                    </span>
                  ))}
                </h1>
                {view === 'day' && <p className="text-sm text-muted first-letter:uppercase">{at.toLocaleDateString(getLocale(), { weekday: 'long' })}</p>}
              </div>
              {data.loading && (
                <span role="status" aria-label={t('Loading…')} className="mr-1 h-4 w-4 animate-spin rounded-full border-2 border-muted border-t-transparent" />
              )}
              <button type="button" onClick={() => step(-1)} aria-label={before} title={before} className={iconButtonClass()}>
                <UiIcon name="chevronLeft" />
              </button>
              <button type="button" onClick={() => go(view, todayKey)} className={buttonClass()}>
                {t('Today')}
              </button>
              <button type="button" onClick={() => step(1)} aria-label={after} title={after} className={iconButtonClass()}>
                <UiIcon name="chevronRight" />
              </button>
            </div>
            <div className="col-start-1 row-start-2 flex min-h-0 min-w-0 flex-col">
              {data.eventsError && (
                <div className="px-4 pb-3">
                  <ErrorMessage error={data.eventsError} onRetry={data.refetchEvents} />
                </div>
              )}
              {view === 'month' && (
                <MonthView days={monthGrid(year, month, weekStart)} month={month} items={items} clicked={clicked} openKey={shown?.key ?? null} onClick={(day) => put('month', date, day)} onOpen={openItem} onDay={(day) => go('day', day, day)} onNew={add} />
              )}
              {view === 'week' && (
                // Two fingers sideways on a trackpad, anywhere on the calendar: the week before or after (useWeekSwipe).
                <div className="flex min-h-0 flex-1 overflow-hidden">
                  <div ref={weekSlide} className="flex min-h-0 min-w-0 flex-1 flex-col">
                    <TimeGrid days={weekOf(date, weekStart)} clicked={clicked} items={items} openKey={shown?.key ?? null} onOpen={openItem} onDay={(day) => go('day', day, day)} onNew={add} />
                  </div>
                </div>
              )}
              {view === 'day' && (
                <div className="flex min-h-0 flex-1">
                  <TimeGrid days={[at]} items={items} openKey={shown?.key ?? null} onOpen={openItem} onNew={add} />
                  <aside ref={panelBox} aria-label={t('Details')} onInput={panel.onInput} className={`hidden w-72 shrink-0 overflow-y-auto border-l border-t border-separator p-4 ${searching ? '' : 'lg:block'}`}>
                    {beside && details ? details : <p className="grid h-full place-items-center text-sm text-muted">{t('No event selected')}</p>}
                  </aside>
                </div>
              )}
              {view === 'year' && (
                <div className="flex min-h-0 flex-1 px-4 pb-4">
                  <YearView year={year} weekStart={weekStart} onDay={(day) => go('day', day, day)} onMonth={(m) => go('month', year === new Date().getFullYear() && m === new Date().getMonth() ? todayKey : dateKey(new Date(year, m, 1)))} />
                </div>
              )}
            </div>
            {searching && <SearchResults query={query} sources={sources} hidden={hidden} showDone={showDone} today={todayKey} openKey={open?.key ?? null} onOpen={openFound} />}
          </div>
        </div>
      </section>

      {open && shown && !beside && (
        <Popover key={open.key} at={open.at} label={shown.title} onClose={() => setOpen(null)}>
          {details}
        </Popover>
      )}
      {adding && sources.userId != null && (
        <Popover at={adding.at} label={t('New event')} onClose={() => setAdding(null)}>
          <NewItem key={`${adding.day}${adding.time}`} userId={sources.userId} courses={courses} notes={data.notes !== null} day={adding.day} time={adding.time} onClose={() => setAdding(null)} />
        </Popover>
      )}

      <UndatedCard courseIds={courseIds} sources={sources} />
      {data.slots && data.slots.length > 0 && <SignupSlotsCard groups={data.slots} bookings={data.bookings} myGroups={sources.groups} onChange={refresh} />}
    </div>
  );
}
