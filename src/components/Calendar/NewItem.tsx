import { useRef, useState } from 'react';
import type { Course } from '../../api/types';
import { useHasUnsaved } from '../../context/TrailContext';
import { useCalendarRefresh } from '../../hooks/useCalendarRange';
import { t } from '../../i18n';
import { PersonalEventForm } from '../CalendarTools';
import { AddNoteForm } from '../TodoCard';
import { Segmented } from '../Segmented';
import { useTyped } from './useTyped';

/**
 * A new event on the student's own calendar, or a To Do note, on `day` (and at `time`, "14:30"). `notes`: the school has them.
 * Both forms stay while the other shows, so nothing typed is lost between them, and Cancel is about both. It opens on the
 * one with text kept from before.
 */
export function NewItem({ userId, courses, notes, day, time, onClose }: { userId: number; courses: Course[]; notes: boolean; day: string; time?: string; onClose: () => void }) {
  const refresh = useCalendarRefresh();
  const has = useHasUnsaved();
  const [kind, setKind] = useState<'event' | 'note'>(() => (notes && !has(`new event ${day}`) && has(`new note ${day}`) ? 'note' : 'event'));
  const box = useRef<HTMLDivElement>(null);
  const { leave } = useTyped(box);
  const done = () => {
    refresh();
    onClose();
  };
  return (
    <div ref={box} className="space-y-3">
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
      <div hidden={kind !== 'event'}>
        <PersonalEventForm userId={userId} day={day} time={time} onDone={done} onCancel={onClose} leave={leave} />
      </div>
      {notes && (
        <div hidden={kind !== 'note'}>
          <AddNoteForm courses={courses} day={day} onAdded={done} onCancel={onClose} leave={leave} />
        </div>
      )}
    </div>
  );
}
