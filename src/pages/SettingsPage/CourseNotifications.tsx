import { useState } from 'react';
import { Card, EmptyState, ErrorMessage, Spinner } from '../../components/ui';
import { useApi } from '../../context/AuthContext';
import { useQueryStore } from '../../context/DataContext';
import { courseNotificationsKey, useCourseNotifications, useVisibleCourses } from '../../hooks/useCanvasData';
import { t } from '../../i18n';

// Settings → Canvas account: muting one course's notifications (Canvas's per-course switch on its Notifications page,
// GraphQL updateNotificationPreferences). Token mode, as the rest of the tab.

/**
 * Each course shown in Courseline with a switch: off, Canvas sends nothing about that course, whatever the categories
 * above say. The switch moves at once and goes back if Canvas refuses.
 */
export function CourseNotifications() {
  const api = useApi();
  const store = useQueryStore();
  const courses = useVisibleCourses();
  const ids = courses.data?.map((c) => c.id);
  const enabled = useCourseNotifications(ids);
  const [pending, setPending] = useState<Record<number, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const change = async (courseId: number, on: boolean) => {
    setPending((p) => ({ ...p, [courseId]: on }));
    setError(null);
    try {
      await api.setCourseNotifications(courseId, on);
      if (ids) store.update<Record<number, boolean>>(courseNotificationsKey(ids), (all) => ({ ...all, [courseId]: on }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(({ [courseId]: _done, ...rest }) => rest);
    }
  };
  const list = (courses.data ?? []).filter((c) => enabled.data?.[c.id] !== undefined);
  return (
    <Card title={t('Notifications by course')}>
      <p className="-mt-1 mb-3 text-sm text-muted">{t('A muted course sends you no notifications at all, whatever the settings above say.')}</p>
      {enabled.error ? (
        <ErrorMessage error={enabled.error} onRetry={enabled.refetch} />
      ) : !enabled.data || !courses.data ? (
        <Spinner />
      ) : list.length === 0 ? (
        <EmptyState>{t('Canvas did not say which courses notify you.')}</EmptyState>
      ) : (
        <ul className="divide-y divide-separator">
          {list.map((c) => {
            const on = pending[c.id] ?? enabled.data![c.id];
            const name = c.name ?? c.course_code ?? String(c.id);
            return (
              <li key={c.id}>
                <label className="flex cursor-pointer items-center gap-3 py-2.5 text-sm">
                  <span className="min-w-0 flex-1 truncate">{name}</span>
                  <span className="text-xs text-muted">{on ? t('On') : t('Muted')}</span>
                  <input
                    type="checkbox"
                    role="switch"
                    checked={on}
                    disabled={c.id in pending}
                    aria-label={t('Notifications from {name}', { name })}
                    onChange={(e) => void change(c.id, e.target.checked)}
                    className="h-4 w-4 accent-accent-600"
                  />
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
    </Card>
  );
}
