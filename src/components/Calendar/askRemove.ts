import type { CalendarEvent, SeriesScope } from '../../api/types';
import { t } from '../../i18n';
import { inSeries } from '../../lib/calendar';
import { ask, askWhich } from '../Question';

/** Asks before an event is deleted (which ones, in a series) or a booking canceled, on the computer and the phone alike. */
export async function askRemoveEvent(e: CalendarEvent, booked: boolean): Promise<{ which?: SeriesScope } | null> {
  if (booked) return (await ask({ text: t('Cancel your booking “{name}”?', { name: e.title }), action: t('Cancel booking'), cancel: t('Keep it') })) ? {} : null;
  if (!inSeries(e)) return (await ask({ text: t('Delete the event “{name}”? This cannot be undone.', { name: e.title }), action: t('Delete') })) ? {} : null;
  const which = await askWhich<SeriesScope>({
    title: t('Delete'),
    text: t('Delete which events?'),
    choices: [
      { value: 'one', label: t('This event') },
      { value: 'following', label: t('This and the following') },
      { value: 'all', label: t('All in the series') },
    ],
  });
  return which && { which };
}

export const askRemoveNote = (name: string) => ask({ text: t('Delete the note “{name}”? This cannot be undone.', { name }), action: t('Delete') });
