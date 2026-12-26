// Settings → Notifications: Canvas's notification preferences as a table, one row per category (with a line on when
// Canvas sends it) and one column per channel: each email address and the push devices. Each cell is a frequency.
// Email only was offered before; push is the same endpoint, so both are read and changed the same way.
import { useEffect, useState, type CSSProperties } from 'react';
import type { CommunicationChannel, NotificationFrequency } from '../../api/types';
import { useApi } from '../../context/AuthContext';
import { useQueryStore } from '../../context/DataContext';
import { useChannelNotificationPreferences, useNotificationChannels } from '../../hooks/useCanvasData';
import { categoryLabel, FREQUENCIES, notificationRows } from '../../lib/notifications';
import { Select } from '../../components/Select';
import { Card, EmptyState, ErrorMessage, Spinner } from '../../components/ui';
import { t } from '../../i18n';
import { OpenCanvasSettings, refusedByCanvas } from './AccountShared';

const FREQUENCY_LABELS: Record<NotificationFrequency, string> = {
  immediately: 'Right away',
  daily: 'Daily summary',
  weekly: 'Weekly summary',
  never: 'Off',
};

/** A column's name: the address, or "Push notifications" for a device (its address is a device token, not shown). */
const channelLabel = (c: CommunicationChannel) => (c.type === 'push' ? t('Push notifications') : c.address);

/** The table is long: with little room kept for it, the card below would jump off the screen when it comes. */
const Waiting = () => (
  <div className="grid min-h-[60vh] place-items-center">
    <Spinner />
  </div>
);

/**
 * How often Canvas sends the student each kind of notification, by email and push (Canvas's Notifications page). A
 * change is shown at once and sent to Canvas, then the table is read again; if Canvas refuses, the old choice comes
 * back with the reason. Muting one course is in its own card (CourseNotifications).
 */
export function NotificationSettings() {
  const channels = useNotificationChannels();
  return (
    <Card title={t('Notifications')} action={<OpenCanvasSettings path="/profile/communication" />}>
      <p className="-mt-1 mb-3 text-sm text-muted">{t('Canvas’s own emails and push alerts, for every course.')}</p>
      {channels.error ? (
        refusedByCanvas(channels.error) ? (
          <EmptyState>{t('Canvas did not let Courseline read your notification settings.')}</EmptyState>
        ) : (
          <ErrorMessage error={channels.error} onRetry={channels.refetch} />
        )
      ) : !channels.data ? (
        <Waiting />
      ) : channels.data.length === 0 ? (
        <EmptyState>{t('No email address or push device in your Canvas account.')}</EmptyState>
      ) : (
        <NotificationTable channels={channels.data} />
      )}
    </Card>
  );
}

function NotificationTable({ channels }: { channels: CommunicationChannel[] }) {
  const api = useApi();
  const store = useQueryStore();
  const prefs = useChannelNotificationPreferences(channels.map((c) => c.id));
  const [problem, setProblem] = useState<string | null>(null);
  // Shown while Canvas saves, so the picker does not jump back. Keyed "channelId:category".
  const [pending, setPending] = useState<Record<string, NotificationFrequency>>({});
  // Once Canvas has been read again, its answer is the truth: the picks shown while saving are dropped.
  useEffect(() => setPending({}), [prefs.data]);

  if (prefs.error) {
    return refusedByCanvas(prefs.error) ? (
      <EmptyState>{t('Canvas did not let Courseline read your notification settings.')}</EmptyState>
    ) : (
      <ErrorMessage error={prefs.error} onRetry={prefs.refetch} />
    );
  }
  if (!prefs.data) return <Waiting />;
  const rows = notificationRows(prefs.data);
  if (!rows.length) return <EmptyState>{t('Canvas lists no notifications for your addresses.')}</EmptyState>;

  const change = async (channel: CommunicationChannel, category: string, frequency: NotificationFrequency) => {
    const slot = `${channel.id}:${category}`;
    setProblem(null);
    setPending((p) => ({ ...p, [slot]: frequency }));
    try {
      await api.setNotificationCategory(channel.id, category, frequency);
      store.refreshStartingWith('notificationPrefs');
    } catch (err) {
      setPending(({ [slot]: _dropped, ...rest }) => rest);
      setProblem(refusedByCanvas(err) ? t('Canvas did not allow this change. Your school decides what can be changed.') : err instanceof Error ? err.message : String(err));
    }
  };

  const cellClass = 'align-top max-md:block max-md:py-1 md:px-2 md:py-2 md:max-lg:px-1.5 md:max-lg:last:pr-0';
  const address = (c: (typeof channels)[number]) => (
    <span aria-hidden className="mb-0.5 block truncate text-xs text-muted md:hidden">
      {channelLabel(c)}
    </span>
  );
  return (
    <>
      {problem && (
        <p role="alert" className="mb-2 text-xs text-red-700 dark:text-red-300">
          {problem}
        </p>
      )}
      {/* On a phone each category is a block, with each address and its choice under it: columns would not fit. */}
      {/* On an upright tablet the choices have a set width, so that two addresses fit whatever is chosen, and the category the rest; more scroll sideways. */}
      <div className="md:overflow-x-auto">
        <table style={{ '--needed': `${6 + channels.length * 10.75}rem` } as CSSProperties} className="w-full border-collapse text-sm max-md:block md:min-w-(--needed) md:max-lg:table-fixed">
          <caption className="sr-only">{t('Notifications')}</caption>
          <thead className="max-md:sr-only">
            <tr className="border-b border-separator text-left text-xs text-muted">
              <th scope="col" className="py-2 pr-3 font-medium md:max-lg:pr-2">
                {t('Category')}
              </th>
              {channels.map((c) => (
                <th key={c.id} scope="col" className="max-w-[12rem] px-2 py-2 font-medium md:max-lg:w-43 md:max-lg:px-1.5 md:max-lg:last:pr-0">
                  <span className="block truncate" title={channelLabel(c)}>
                    {channelLabel(c)}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-separator max-md:block">
            {rows.map((row) => {
              const name = t(categoryLabel(row.key));
              return (
                <tr key={row.key} className="max-md:block max-md:py-2">
                  <th scope="row" className="py-2 text-left align-top font-normal max-md:block md:max-w-[16rem] md:pr-3 md:max-lg:pr-2 md:max-lg:break-words">
                    <span className="block">{name}</span>
                    {row.explanation && <span className="block text-xs text-muted">{t(row.explanation)}</span>}
                  </th>
                  {channels.map((c) => {
                    const cell = row.cells.get(c.id);
                    if (!cell) {
                      return (
                        <td key={c.id} className={`${cellClass} text-muted`}>
                          {address(c)}
                          <span aria-label={t('Not offered for this address')}>—</span>
                        </td>
                      );
                    }
                    const picked = pending[`${c.id}:${row.key}`] as NotificationFrequency | undefined;
                    const frequency = picked ?? cell.frequency;
                    return (
                      <td key={c.id} className={cellClass}>
                        {address(c)}
                        <Select
                          label={t('How often to send {category} to {channel}', { category: name, channel: channelLabel(c) })}
                          title={name}
                          size="sm"
                          className="w-full min-w-[8.5rem] md:max-lg:pointer-coarse:text-sm!"
                          value={frequency}
                          onChange={(f) => void change(c, row.key, f as NotificationFrequency)}
                          options={[...(frequency === 'mixed' ? [{ value: 'mixed', label: t('Mixed'), disabled: true }] : []), ...FREQUENCIES.map((f) => ({ value: f, label: t(FREQUENCY_LABELS[f]) }))]}
                        />
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
