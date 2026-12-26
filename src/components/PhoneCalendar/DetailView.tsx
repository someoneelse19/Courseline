import { useMemo, useState } from 'react';
import { useApi } from '../../context/AuthContext';
import { useCalendarRefresh, useRemoveEvent } from '../../hooks/useCalendarRange';
import { useUndatedEvents } from '../../hooks/useCanvasData';
import { t } from '../../i18n';
import { inSeries, isOwnPersonalEvent, daysText, lastWholeDay } from '../../lib/calendar';
import { eventCalendar } from '../../lib/calendarFilter';
import type { CalItem } from '../../lib/calendarLayout';
import { loadFailure } from '../../lib/loadFailure';
import { askRemoveEvent, askRemoveNote } from '../Calendar/askRemove';
import { HtmlContent } from '../HtmlContent';
import { UiIcon } from '../icons';
import { OpenInCanvas } from '../OpenInCanvas';
import { barButton, RowGroup } from '../Sheet';
import { EmptyState, ErrorMessage, Spinner } from '../ui';
import { useMonthItems, usePhoneCalendar } from './CalendarContext';
import { BackButton, Bar } from './Bar';
import { capital, clockText, dayText } from './ItemViews';
import { monthOf, placeOf } from './model';

/** An event's or a note's own screen, as when one is tapped on the iPhone's calendar. */
export function DetailView({ itemKey, day, back, onBack, onEdit }: { itemKey: string; day: string; back: string; onBack: () => void; onEdit: (item: CalItem) => void }) {
  const { sources } = usePhoneCalendar();
  const month = useMonthItems(monthOf(day));
  const undated = useUndatedEvents(sources.contexts);
  const item = useMemo<CalItem | undefined>(() => {
    const dated = month.list.find((i) => i.key === itemKey);
    if (dated) return dated;
    const event = undated.data?.find((e) => `e${e.id}` === itemKey);
    return event && { key: itemKey, kind: 'event', event, title: event.title, color: sources.eventColor(event), calendar: eventCalendar(event), days: [], bar: true, start: null, end: null };
  }, [month.list, undated.data, itemKey, sources]);
  const booked = item?.kind === 'event' && month.cancels.has(item.event.id);
  const own = item?.kind === 'note' || (item?.kind === 'event' && !booked && isOwnPersonalEvent(item.event, sources.userId));
  const canvas = item?.kind === 'event' ? item.event.html_url : undefined;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Bar left={<BackButton label={back} onClick={onBack} />}>
        {canvas && <OpenInCanvas href={canvas} inBar />}
        {own && item && (
          <button type="button" onClick={() => onEdit(item)} aria-label={t('Edit')} title={t('Edit')} className={barButton}>
            <UiIcon name="pencil" />
          </button>
        )}
      </Bar>
      {!item && <h1 className="sr-only">{t('Calendar')}</h1>}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-2 pb-[calc(1.5rem+var(--safe-bottom))]">
        {item ? <Details key={item.key} item={item} booked={booked} own={own} cancels={month.cancels} onGone={onBack} /> : month.loading || undated.loading ? <Spinner /> : month.error ? <ErrorMessage error={month.error} onRetry={month.refetch} /> : month.eventsError ? <ErrorMessage error={month.eventsError} onRetry={month.refetchEvents} /> : loadFailure(undated.error) ? <ErrorMessage error={undated.error!} onRetry={undated.refetch} /> : <EmptyState>{t('This is no longer on the calendar.')}</EmptyState>}
      </div>
    </div>
  );
}

function when(item: CalItem): string[] {
  const long = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' } as const;
  if (item.kind !== 'event') return [dayText(item.days[0], long)];
  const e = item.event;
  if (!e.start_at && !e.all_day) return [t('No date')];
  // From one midnight to another is whole days, as on the computer (ItemDetails).
  if (e.all_day || lastWholeDay(e) || item.start === null) return [capital(daysText(e) ?? dayText(item.days[0], long)), t('All day')];
  const [start, end] = [new Date(item.start), new Date(item.end ?? item.start)];
  if (item.days.length <= 1 && start.toDateString() === end.toDateString()) return [dayText(start, long), item.end && item.end !== item.start ? `${clockText(start)} – ${clockText(end)}` : clockText(start)];
  const short = { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' } as const;
  return [`${dayText(start, short)}, ${clockText(start)}`, `– ${dayText(end, short)}, ${clockText(end)}`];
}

function Details({ item, booked, own, cancels, onGone }: { item: CalItem; booked: boolean; own: boolean; cancels: ReadonlyMap<number, number>; onGone: () => void }) {
  const { sources } = usePhoneCalendar();
  const api = useApi();
  const refresh = useCalendarRefresh();
  const removeEvent = useRemoveEvent(cancels);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<Error | null>(null);
  const event = item.kind === 'event' ? item.event : null;
  const series = !!event && inSeries(event);
  const where = event ? [event.location_name, event.location_address].filter(Boolean).join(', ') : '';
  const calendar = placeOf(item, sources) ?? (item.kind === 'note' ? t('Notes') : t('My events'));

  const remove = async () => {
    const sure = event ? await askRemoveEvent(event, booked) : (await askRemoveNote(item.title)) && {};
    if (!sure) return;
    setBusy(true);
    setFailed(null);
    try {
      if (item.kind === 'note') {
        await api.deletePlannerNote(item.note.id);
        refresh();
      } else if (event) await removeEvent(event, sure.which);
      onGone();
    } catch (err) {
      setFailed(err as Error);
      setBusy(false);
    }
  };
  const danger = 'w-full px-4 py-3 text-center text-red-600 active:bg-fill disabled:opacity-50 dark:text-red-400';

  return (
    <>
      <h1 className="text-2xl leading-tight font-bold">{item.title}</h1>
      {where && <p className="mt-1 text-[15px] text-muted">{where}</p>}
      <p className="mt-3 mb-5 text-[15px]">
        {when(item).map((line) => (
          <span key={line} className="block">{line}</span>
        ))}
        {series && <span className="block text-muted">{t('Repeats')}</span>}
      </p>
      <RowGroup>
        <div className="flex items-center gap-3 px-4 py-3">
          <span className="flex-1">{t('Calendar')}</span>
          <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
          <span className="min-w-0 truncate text-muted">{calendar}</span>
        </div>
        {booked && <p className="px-4 py-3 text-muted">{t('Your booking')}</p>}
      </RowGroup>
      {event?.description && (
        <RowGroup>
          <div className="px-4 py-3">
            <HtmlContent html={event.description} />
          </div>
        </RowGroup>
      )}
      {item.kind === 'note' && item.note.description && (
        <RowGroup>
          <p className="px-4 py-3 whitespace-pre-wrap">{item.note.description}</p>
        </RowGroup>
      )}
      {failed && <ErrorMessage action error={failed} />}
      {(own || booked) && (
        <RowGroup>
          <button type="button" disabled={busy} onClick={() => void remove()} className={danger}>
            {booked ? t('Cancel booking') : t('Delete')}
          </button>
        </RowGroup>
      )}
    </>
  );
}
