import { useMemo, useState } from 'react';
import { useApi } from '../../context/AuthContext';
import type { SeriesScope } from '../../api/types';
import { useCalendarRefresh, useRemoveEvent } from '../../hooks/useCalendarRange';
import { useUndatedEvents } from '../../hooks/useCanvasData';
import { t } from '../../i18n';
import { inSeries, isOwnPersonalEvent } from '../../lib/calendar';
import { eventCalendar } from '../../lib/calendarFilter';
import type { CalItem } from '../../lib/calendarLayout';
import { HtmlContent } from '../HtmlContent';
import { UiIcon } from '../icons';
import { barButton, RowGroup, Sheet } from '../Sheet';
import { EmptyState, ErrorMessage, Spinner } from '../ui';
import { useMonthItems, usePhoneCalendar } from './CalendarContext';
import { BackButton, Bar } from './Bar';
import { clockText, dayText } from './ItemViews';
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
        {canvas && (
          <a href={canvas} target="_blank" rel="noreferrer" aria-label={t('Open in Canvas')} title={t('Open in Canvas')} className={barButton}>
            <UiIcon name="newWindow" />
          </a>
        )}
        {own && item && (
          <button type="button" onClick={() => onEdit(item)} aria-label={t('Edit')} title={t('Edit')} className={barButton}>
            <UiIcon name="pencil" />
          </button>
        )}
      </Bar>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-2 pb-[calc(1.5rem+var(--safe-bottom))]">
        {item ? <Details key={item.key} item={item} booked={booked} own={own} cancels={month.cancels} onGone={onBack} /> : month.loading || undated.loading ? <Spinner /> : <EmptyState>{t('This is no longer on the calendar.')}</EmptyState>}
      </div>
    </div>
  );
}

function when(item: CalItem): string[] {
  const long = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' } as const;
  if (item.kind !== 'event') return [dayText(item.days[0], long)];
  const e = item.event;
  if (!e.start_at && !e.all_day) return [t('No date')];
  if (e.all_day || item.start === null) return [dayText(item.days[0], long), t('All day')];
  const [start, end] = [new Date(item.start), new Date(item.end ?? item.start)];
  if (item.days.length <= 1 && start.toDateString() === end.toDateString()) return [dayText(start, long), item.end && item.end !== item.start ? `${clockText(start)} – ${clockText(end)}` : clockText(start)];
  const short = { weekday: 'short', month: 'short', day: 'numeric' } as const;
  return [`${dayText(start, short)}, ${clockText(start)}`, `– ${dayText(end, short)}, ${clockText(end)}`];
}

function Details({ item, booked, own, cancels, onGone }: { item: CalItem; booked: boolean; own: boolean; cancels: ReadonlyMap<number, number>; onGone: () => void }) {
  const { sources } = usePhoneCalendar();
  const api = useApi();
  const refresh = useCalendarRefresh();
  const removeEvent = useRemoveEvent(cancels);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<Error | null>(null);
  const event = item.kind === 'event' ? item.event : null;
  const series = !!event && inSeries(event);
  const where = event ? [event.location_name, event.location_address].filter(Boolean).join(', ') : '';
  const calendar = placeOf(item, sources) ?? (item.kind === 'note' ? t('Notes') : t('My events'));

  const remove = async (which?: SeriesScope) => {
    const question = booked ? t('Cancel your booking “{name}”?', { name: item.title }) : t('Delete the event “{name}”? This cannot be undone.', { name: item.title });
    if (!which && event && !window.confirm(question)) return;
    if (item.kind === 'note' && !window.confirm(t('Delete the note “{name}”? This cannot be undone.', { name: item.title }))) return;
    setAsking(false);
    setBusy(true);
    setFailed(null);
    try {
      if (item.kind === 'note') {
        await api.deletePlannerNote(item.note.id);
        refresh();
      } else if (event) await removeEvent(event, which);
      onGone();
    } catch (err) {
      setFailed(err as Error);
      setBusy(false);
    }
  };
  const danger = 'w-full px-4 py-3 text-center text-red-600 active:bg-fill disabled:opacity-50 dark:text-red-400';

  return (
    <>
      <h2 className="text-2xl leading-tight font-bold">{item.title}</h2>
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
      {failed && <ErrorMessage error={failed} />}
      {(own || booked) && (
        <RowGroup>
          <button type="button" disabled={busy} onClick={() => (series && !booked ? setAsking(true) : void remove())} className={danger}>
            {booked ? t('Cancel booking') : t('Delete')}
          </button>
        </RowGroup>
      )}
      {asking && (
        <Sheet title={t('Delete which events?')} onClose={() => setAsking(false)}>
          <RowGroup>
            {([['one', t('This event')], ['following', t('This and the following')], ['all', t('All in the series')]] as [SeriesScope, string][]).map(([scope, label]) => (
              <button key={scope} type="button" onClick={() => void remove(scope)} className={danger}>
                {label}
              </button>
            ))}
          </RowGroup>
        </Sheet>
      )}
    </>
  );
}
