import { useState, type FormEvent } from 'react';
import type { AppointmentGroup, CalendarEvent, Group } from '../api/types';
import { useApi } from '../context/AuthContext';
import { getLocale, t } from '../i18n';
import { eventTime, inSeries, openSlots, sheetGroups, personalEventFields, personalEventInput, REPEAT_MAX, REPEATS, sheetFull, type Booking, type PersonalEventFields, type Repeat } from '../lib/calendar';
import { buttonClass, Card, ErrorMessage, ExternalLabel, fieldClass, linkClass } from './ui';

// calendar-dashboard (finish): the calendar's scheduler sign-ups, personal event form and calendar feed button.

/** At most this many open slots per sheet; the rest are in Canvas. */
const SLOTS_SHOWN = 8;

const slotDay = (e: CalendarEvent) => (e.start_at ? new Date(e.start_at).toLocaleDateString(getLocale(), { weekday: 'short', month: 'short', day: 'numeric' }) : '');

/**
 * "Sign-up slots": each sheet the student can book, its open slots, and Reserve (with a confirm). A sheet booked by
 * groups books for the student's group in it (a choice when they are in more than one), and says so when they are in none.
 */
export function SignupSlotsCard({ groups, bookings, myGroups = [], onChange }: { groups: AppointmentGroup[]; bookings: Booking[]; myGroups?: Group[]; onChange: () => void }) {
  const api = useApi();
  const [busy, setBusy] = useState<number | null>(null);
  const [failed, setFailed] = useState<Error | null>(null);
  // The group each group sheet books for, when the student picked one.
  const [forGroup, setForGroup] = useState<Record<number, number>>({});
  const now = new Date();

  const reserve = async (group: AppointmentGroup, slot: CalendarEvent, team?: Group) => {
    const question = team
      ? t('Reserve {name} on {date}, {time} for {group}?', { name: group.title, date: slotDay(slot), time: eventTime(slot), group: team.name })
      : t('Reserve {name} on {date}, {time}?', { name: group.title, date: slotDay(slot), time: eventTime(slot) });
    if (!window.confirm(question)) return;
    setBusy(slot.id);
    setFailed(null);
    try {
      await api.reserveSlot(slot.id, team?.id);
      onChange();
    } catch (err) {
      setFailed(err as Error);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card title={t('Sign-up slots')}>
      {failed && <ErrorMessage error={failed} />}
      <ul className="space-y-4">
        {groups.map((group) => {
          const open = openSlots([group], now);
          const full = sheetFull(group, bookings);
          const mine = bookings.filter((b) => b.group.id === group.id);
          const byGroup = group.participant_type === 'Group';
          const teams = sheetGroups(group, myGroups);
          const team = teams.find((g) => g.id === forGroup[group.id]) ?? teams[0];
          return (
            <li key={group.id}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <p className="font-medium">{group.title}</p>
                {group.html_url && (
                  <a href={group.html_url} target="_blank" rel="noreferrer" className={`text-xs ${linkClass}`}>
                    <ExternalLabel>{t('Open in Canvas')}</ExternalLabel>
                  </a>
                )}
              </div>
              {group.location_name && <p className="text-xs text-muted">{group.location_name}</p>}
              {mine.length > 0 && (
                <p className="mt-1 text-xs text-muted">
                  {t('Booked: {times}', { times: mine.map((b) => `${slotDay(b.slot)} ${eventTime(b.slot)}`).join(', ') })}
                </p>
              )}
              {byGroup && teams.length > 1 && (
                <label className="mt-1 flex items-center gap-2 text-xs text-muted">
                  {t('Book for')}
                  <select value={team?.id} onChange={(e) => setForGroup((m) => ({ ...m, [group.id]: Number(e.target.value) }))} className={`${fieldClass} px-2 py-1`}>
                    {teams.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {byGroup && teams.length === 1 && <p className="mt-1 text-xs text-muted">{t('Booked for your group, {group}.', { group: teams[0].name })}</p>}
              {byGroup && teams.length === 0 ? (
                <p className="mt-1 text-sm text-muted">{t('This sheet is booked by groups, and you are not in one of its groups. Open it in Canvas.')}</p>
              ) : full ? (
                <p className="mt-1 text-sm text-muted">{t('You have booked as many slots as this sheet allows.')}</p>
              ) : open.length === 0 ? (
                <p className="mt-1 text-sm text-muted">{t('No open slots.')}</p>
              ) : (
                <ul className="mt-2 space-y-1" aria-label={t('Open slots for {name}', { name: group.title })}>
                  {open.slice(0, SLOTS_SHOWN).map(({ slot }) => (
                    <li key={slot.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-surface-2 px-3 py-1.5 text-sm">
                      <span className="mr-auto">
                        {slotDay(slot)} · {eventTime(slot)}
                        {slot.available_slots != null && <span className="text-xs text-muted"> · {t('{n} left', { n: slot.available_slots })}</span>}
                      </span>
                      <button type="button" disabled={busy !== null} onClick={() => reserve(group, slot, byGroup ? team : undefined)} className={buttonClass('primary', 'xs')}>
                        {t('Reserve')}
                      </button>
                    </li>
                  ))}
                  {open.length > SLOTS_SHOWN && <li className="text-xs text-muted">{t('+{n} more', { n: open.length - SLOTS_SHOWN })}</li>}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** "14:30" to "15:30"; the last hour of the day ends at 23:59. */
const hourAfter = (time: string) => (time >= '23' ? '23:59' : `${String(Number(time.slice(0, 2)) + 1).padStart(2, '0')}${time.slice(2)}`);

const repeatLabel = (r: Repeat) => ({ none: t('Does not repeat'), daily: t('Every day'), weekly: t('Every week'), biweekly: t('Every two weeks'), monthly: t('Every month') })[r];

/**
 * Add or edit a personal event: title, day, start and end time or all day, optional place; a new one can repeat (a
 * series of up to REPEAT_MAX) and starts at `time`, for an hour. Editing one of a series changes that one only.
 */
export function PersonalEventForm({ userId, day, time = '09:00', event, onDone, onCancel }: { userId: number; day: string; time?: string; event?: CalendarEvent; onDone: () => void; onCancel: () => void }) {
  const api = useApi();
  const [fields, setFields] = useState<PersonalEventFields>(() =>
    event ? personalEventFields(event) : { title: '', date: day, start: time, end: hourAfter(time), location: '', allDay: false, repeat: 'none', count: 8 },
  );
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<Error | null>(null);
  const input = personalEventInput(fields);
  const set = (key: keyof PersonalEventFields) => (e: { target: { value: string } }) => setFields((f) => ({ ...f, [key]: e.target.value }));
  const backwards = !fields.allDay && fields.start && fields.end && fields.end <= fields.start;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!input) return;
    setBusy(true);
    setFailed(null);
    try {
      await (event ? api.updatePersonalEvent(event.id, input, inSeries(event) ? 'one' : undefined) : api.createPersonalEvent(userId, input));
      onDone();
    } catch (err) {
      setFailed(err as Error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3" aria-label={event ? t('Edit event') : t('New event')}>
      <input value={fields.title} onChange={set('title')} placeholder={t('Event title')} aria-label={t('Event title')} required className={`${fieldClass} w-full px-2 py-1.5`} />
      <input value={fields.location} onChange={set('location')} placeholder={t('Location (optional)')} aria-label={t('Location (optional)')} className={`${fieldClass} w-full px-2 py-1.5`} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <input type="date" value={fields.date} onChange={set('date')} aria-label={t('Day')} required className={`${fieldClass} px-2 py-1.5`} />
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={!!fields.allDay} onChange={(e) => setFields((f) => ({ ...f, allDay: e.target.checked }))} className="h-4 w-4 accent-accent-600" />
          {t('All day')}
        </label>
      </div>
      {!fields.allDay && (
        <div className="flex items-center gap-2 text-sm text-muted">
          <input type="time" value={fields.start} onChange={set('start')} aria-label={t('Starts')} required className={`${fieldClass} px-2 py-1.5 text-label`} />
          <span aria-hidden>–</span>
          <input type="time" value={fields.end} onChange={set('end')} aria-label={t('Ends')} required className={`${fieldClass} px-2 py-1.5 text-label`} />
        </div>
      )}
      {!event && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <select value={fields.repeat ?? 'none'} onChange={(e) => setFields((f) => ({ ...f, repeat: e.target.value as Repeat }))} aria-label={t('Repeats')} className={`${fieldClass} px-2 py-1.5`}>
            {REPEATS.map((r) => (
              <option key={r} value={r}>
                {repeatLabel(r)}
              </option>
            ))}
          </select>
          {fields.repeat && fields.repeat !== 'none' && (
            <label className="flex items-center gap-2">
              <input
                type="number"
                min={2}
                max={REPEAT_MAX}
                value={fields.count ?? 8}
                onChange={(e) => setFields((f) => ({ ...f, count: Number(e.target.value) }))}
                className={`${fieldClass} w-20 px-2 py-1.5`}
              />
              {t('times in all')}
            </label>
          )}
        </div>
      )}
      {event && inSeries(event) && <p className="text-xs text-muted">{t('Changes this event only, not the rest of the series.')}</p>}
      {backwards && <p className="text-xs text-red-700 dark:text-red-300">{t('The end must be after the start.')}</p>}
      {failed && <ErrorMessage error={failed} />}
      <div className="flex gap-2">
        <button type="submit" disabled={busy || !input} className={buttonClass('primary', 'sm')}>
          {event ? t('Save') : t('Add event')}
        </button>
        <button type="button" onClick={onCancel} className={buttonClass('secondary', 'sm')}>
          {t('Cancel')}
        </button>
      </div>
    </form>
  );
}

/** "Calendar feed": fetches the student's .ics address and copies it, with a line on what it is for. */
export function CalendarFeedButton() {
  const api = useApi();
  const [state, setState] = useState<{ url: string | null; copied: boolean } | null>(null);
  const [failed, setFailed] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);

  const copy = async () => {
    setBusy(true);
    setFailed(null);
    try {
      const url = state?.url ?? (await api.getCalendarFeed());
      let copied = false;
      if (url) {
        try {
          await navigator.clipboard.writeText(url);
          copied = true;
        } catch {
          // No clipboard (an insecure page, a refused permission): the address is shown to copy by hand.
        }
      }
      setState({ url, copied });
    } catch (err) {
      setFailed(err as Error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" onClick={copy} disabled={busy} className={buttonClass()}>
        {t('Calendar feed')}
      </button>
      {(state || failed) && (
        <div className="basis-full text-xs text-muted" role="status">
          {failed ? (
            <ErrorMessage error={failed} />
          ) : state?.url ? (
            <>
              <p>
                {state.copied ? t('Feed address copied.') : t('Copy this address:')}{' '}
                {t('Paste it into Google Calendar, Apple Calendar or Outlook to subscribe to your Canvas calendar. Anyone with it can see your calendar, so keep it private.')}
              </p>
              {!state.copied && <input readOnly value={state.url} onFocus={(e) => e.target.select()} aria-label={t('Calendar feed')} className={`${fieldClass} mt-1 w-full px-2 py-1`} />}
            </>
          ) : (
            <p>{t('Canvas did not give a calendar feed for this account.')}</p>
          )}
        </div>
      )}
    </>
  );
}
