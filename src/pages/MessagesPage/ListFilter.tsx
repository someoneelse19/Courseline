import { useEffect, useRef, useState, type ReactNode } from 'react';
import { UiIcon } from '../../components/icons';
import { buttonClass } from '../../components/ui';
import { t } from '../../i18n';
import type { MailView } from '../../lib/messages';
import type { ListChoice } from './ConversationList';

// The Messages list's one filter: a button that opens a menu with the folders, then the course and the person to narrow
// to. Each part is its own choice, as before, so the menu stays open while several are picked.

/** A folder's name in the menu and on the button. */
export const viewLabel = (v: MailView) => ({ all: t('All'), unread: t('Unread'), starred: t('Starred'), archived: t('Archived'), sent: t('Sent'), comments: t('Submission comments') })[v];

const itemClass = (on: boolean) =>
  `flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm ${on ? 'bg-accent-50 font-medium text-accent-700 dark:bg-accent-950 dark:text-accent-300' : 'text-label hover:bg-fill'}`;

/** A labelled run of choices inside the menu. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={title} className="space-y-0.5">
      <p className="px-2 pb-0.5 pt-1 text-[11px] font-semibold uppercase tracking-wide text-muted">{title}</p>
      {children}
    </div>
  );
}

/** The filter menu: folders, then courses and people (each a single choice), over the list. */
export function ListFilter({
  choice,
  onChoice,
  views,
  courses,
  people,
}: {
  choice: ListChoice;
  onChoice: (c: ListChoice) => void;
  views: readonly MailView[];
  courses: readonly { id: number; name?: string }[];
  people: readonly { id: number; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const set = (part: Partial<ListChoice>) => onChoice({ ...choice, ...part });

  // Closes on a click outside the menu or on Escape.
  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  // What the button says: the folder, then the course and person narrowed to.
  const course = courses.find((c) => c.id === choice.courseId);
  const person = people.find((p) => p.id === choice.personId);
  const filtering = choice.view !== 'all' || choice.courseId !== null || choice.personId !== null;
  const summary = [viewLabel(choice.view), course?.name, person?.name].filter(Boolean).join(' · ');

  return (
    <div ref={wrap} className="relative min-w-0 shrink">
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls="messages-filter-menu"
        onClick={() => setOpen((o) => !o)}
        title={t('Filter')}
        className={`${buttonClass('secondary', 'sm')} max-w-[10rem] truncate max-md:h-9 max-md:rounded-full ${filtering ? 'max-md:px-3' : 'max-md:w-9 max-md:p-0'}`}
      >
        {/* On a phone an icon, with the words only while something is filtered out. */}
        <UiIcon name="filter" className="h-5 w-5 shrink-0 md:hidden" />
        <span className={`truncate ${filtering ? '' : 'max-md:sr-only'}`}>{summary}</span>
        <UiIcon name="chevronDown" className="h-3.5 w-3.5 shrink-0 text-muted max-md:hidden" />
      </button>
      {open && (
        <div
          id="messages-filter-menu"
          className="absolute left-0 top-full z-20 mt-1 max-h-96 w-64 space-y-3 max-md:fixed max-md:inset-x-3 max-md:top-auto max-md:max-h-[min(28rem,60dvh)] max-md:w-auto max-md:rounded-xl max-md:p-3 max-md:[&_button]:py-2 overflow-y-auto rounded-md border border-edge bg-surface p-2 shadow-lg"
        >
          <Section title={t('Folders')}>
            {views.map((v) => (
              <button key={v} type="button" aria-pressed={choice.view === v} onClick={() => set({ view: v })} className={itemClass(choice.view === v)}>
                {viewLabel(v)}
              </button>
            ))}
          </Section>
          <Section title={t('Courses')}>
            <button type="button" aria-pressed={choice.courseId === null} onClick={() => set({ courseId: null })} className={itemClass(choice.courseId === null)}>
              {t('All courses')}
            </button>
            {courses.map((c) => (
              <button key={c.id} type="button" aria-pressed={choice.courseId === c.id} onClick={() => set({ courseId: c.id })} className={itemClass(choice.courseId === c.id)}>
                <span className="truncate">{c.name}</span>
              </button>
            ))}
          </Section>
          <Section title={t('People')}>
            <button type="button" aria-pressed={choice.personId === null} onClick={() => set({ personId: null })} className={itemClass(choice.personId === null)}>
              {t('Everyone')}
            </button>
            {people.map((p) => (
              <button key={p.id} type="button" aria-pressed={choice.personId === p.id} onClick={() => set({ personId: p.id })} className={itemClass(choice.personId === p.id)}>
                <span className="truncate">{p.name}</span>
              </button>
            ))}
          </Section>
        </div>
      )}
    </div>
  );
}
