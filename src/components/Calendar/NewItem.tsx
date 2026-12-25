import { useState } from 'react';
import type { Course } from '../../api/types';
import { useUnsaved } from '../../context/TrailContext';
import { useCalendarRefresh } from '../../hooks/useCalendarRange';
import { t } from '../../i18n';
import { newItemFields } from '../../lib/calendar';
import { PersonalEventForm } from '../CalendarTools';
import { AddNoteForm } from '../TodoCard';
import { Segmented } from '../Segmented';

/**
 * A new event on the student's own calendar, or a To Do note, on `day` (and at `time`, "14:30"). `notes`: the school has them.
 * Its two tabs share their fields, as the phone's do (PhoneCalendar/EventSheet.tsx, which keeps them under the same name).
 */
export function NewItem({ userId, courses, notes, day, time, onClose }: { userId: number; courses: Course[]; notes: boolean; day: string; time?: string; onClose: () => void }) {
  const refresh = useCalendarRefresh();
  const [initial] = useState(() => newItemFields(day, time));
  const kept = useUnsaved(`new on ${day}`, initial);
  const [saving, setSaving] = useState(false);
  // The other tab would take away the form that is being saved, and its error with it.
  const typed: typeof kept = {
    ...kept,
    send: async (run) => {
      setSaving(true);
      try {
        return await kept.send(run);
      } finally {
        setSaving(false);
      }
    },
  };
  const kind = notes ? typed.value.kind : 'event';
  const done = () => {
    refresh();
    onClose();
  };
  return (
    <div className="space-y-3">
      {notes && (
        <Segmented
          label={t('What to add')}
          value={kind}
          onChange={(kind) => typed.change({ kind })}
          disabled={saving}
          options={[
            { value: 'event', label: t('Event') },
            { value: 'note', label: t('Note') },
          ]}
        />
      )}
      {kind === 'event' ? (
        <PersonalEventForm userId={userId} day={day} typed={typed} onDone={done} onCancel={onClose} />
      ) : (
        <AddNoteForm courses={courses} day={day} typed={typed} onAdded={done} onCancel={onClose} />
      )}
    </div>
  );
}
