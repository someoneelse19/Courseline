import { useState } from 'react';
import type { Course } from '../../api/types';
import { useCalendarRefresh } from '../../hooks/useCalendarRange';
import { t } from '../../i18n';
import { PersonalEventForm } from '../CalendarTools';
import { AddNoteForm } from '../TodoCard';
import { Segmented } from '../Segmented';

/** A new event on the student's own calendar, or a To Do note, on `day` (and at `time`, "14:30"). `notes`: the school has them. */
export function NewItem({ userId, courses, notes, day, time, onClose }: { userId: number; courses: Course[]; notes: boolean; day: string; time?: string; onClose: () => void }) {
  const refresh = useCalendarRefresh();
  const [kind, setKind] = useState<'event' | 'note'>('event');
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
          onChange={setKind}
          options={[
            { value: 'event', label: t('Event') },
            { value: 'note', label: t('Note') },
          ]}
        />
      )}
      {kind === 'event' ? <PersonalEventForm userId={userId} day={day} time={time} onDone={done} onCancel={onClose} /> : <AddNoteForm courses={courses} day={day} onAdded={done} onCancel={onClose} />}
    </div>
  );
}
