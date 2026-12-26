import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Assignment } from '../api/types';
import { usePhone } from '../hooks/usePhone';
import { formatDue, formatNumber } from '../lib/format';
import type { attemptsInfo } from '../lib/submissionInfo';
import { t } from '../i18n';
import { itemTitleClass } from './ui';

// The top of an assignment's page: its name, its status, the page's button and the facts.

const typeLabels: Record<string, string> = {
  online_upload: 'File upload',
  online_text_entry: 'Text entry',
  online_url: 'Website URL',
  online_quiz: 'Quiz',
  discussion_topic: 'Discussion',
  media_recording: 'Media recording',
  student_annotation: 'Student annotation',
  external_tool: 'External tool',
  on_paper: 'On paper',
};

/** Whether Canvas takes nothing for it online: work handed in on paper, or with no submission at all. */
export const notOnline = (a: Pick<Assignment, 'submission_types'>): boolean =>
  !!a.submission_types?.length && a.submission_types.every((ty) => ty === 'on_paper' || ty === 'none' || ty === 'not_graded');

/** Between the title and what is beside it on a phone, in px (`gap-2`). */
const GAP = 8;

/**
 * On a computer the status and the button (`action`, else `open`) are on the title's line. On a phone the action has its
 * own line under the facts, and what does not fit beside the title without breaking a word of it goes with the facts:
 * the status first, then `open`, which is only an icon there.
 */
export function AssignmentTitle({
  assignment: a,
  formShown,
  attempts,
  status,
  open,
  action,
}: {
  assignment: Assignment;
  formShown: boolean;
  attempts: ReturnType<typeof attemptsInfo>;
  status: ReactNode;
  open: ReactNode;
  action: ReactNode;
}) {
  const phone = usePhone();
  const row = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const statusBox = useRef<HTMLSpanElement>(null);
  const openBox = useRef<HTMLSpanElement>(null);
  const [beside, setBeside] = useState<'both' | 'open' | 'none'>('both');

  const measure = useCallback(() => {
    const width = row.current?.clientWidth;
    const h = title.current;
    if (!width || !h || !statusBox.current) return; // not on a phone, or not drawn
    h.style.cssText = 'width: min-content; flex-shrink: 0';
    const word = Math.ceil(h.getBoundingClientRect().width);
    h.style.cssText = '';
    const icon = openBox.current ? openBox.current.offsetWidth + GAP : 0;
    setBeside(word + GAP + statusBox.current.offsetWidth + icon <= width ? 'both' : word + icon <= width ? 'open' : 'none');
  }, []);
  useLayoutEffect(measure);
  useEffect(() => {
    if (!row.current || typeof ResizeObserver === 'undefined') return;
    const sizes = new ResizeObserver(measure);
    sizes.observe(row.current);
    return () => sizes.disconnect();
  }, [measure, phone]); // the row is only there on a phone

  if (!phone)
    return (
      <>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className={itemTitleClass}>{a.name}</h2>
          <div className="flex flex-wrap items-center gap-2">
            {status}
            {action || open}
          </div>
        </div>
        <Facts a={a} formShown={formShown} attempts={attempts} />
      </>
    );

  const statusPart = (
    <span ref={statusBox} className="flex shrink-0 items-center gap-2">
      {status}
    </span>
  );
  const openPart = open && (
    <span ref={openBox} className="shrink-0">
      {open}
    </span>
  );
  return (
    <>
      <div ref={row} className="flex items-start justify-between gap-2">
        <h2 ref={title} className={itemTitleClass}>
          {a.name}
        </h2>
        {beside !== 'none' && (
          <div className="flex shrink-0 items-center gap-2 empty:hidden">
            {beside === 'both' && statusPart}
            {openPart}
          </div>
        )}
      </div>
      <Facts
        a={a}
        formShown={formShown}
        attempts={attempts}
        end={
          beside !== 'both' && (
            <>
              {statusPart}
              {beside === 'none' && openPart}
            </>
          )
        }
      />
      {action && <div className="mt-3">{action}</div>}
    </>
  );
}

/** The assignment's facts as one wrapping line under the title: "Due … · 10 pts · Closes …". How to submit and which
 *  file types are allowed only appear when the submission form (which says both) is not on the page. `end`: after them, on a phone. */
function Facts({ a, formShown, attempts, end }: { a: Assignment; formShown: boolean; end?: ReactNode; attempts: ReturnType<typeof attemptsInfo> }) {
  const facts: { label?: string; value: string }[] = [
    a.due_at ? { label: t('Due'), value: formatDue(a.due_at) } : { value: t('No due date') },
    { value: a.points_possible != null ? t('{n} pts', { n: formatNumber(a.points_possible) }) : t('No points') },
  ];
  if (a.unlock_at) facts.push({ label: t('Available from'), value: formatDue(a.unlock_at) });
  if (a.lock_at) facts.push({ label: t('Closes'), value: formatDue(a.lock_at) });
  if (attempts) facts.push({ label: t('Attempts'), value: t('{used} of {allowed} used', { used: attempts.used, allowed: attempts.allowed }) });
  if (!formShown) {
    if (notOnline(a)) facts.push({ value: a.submission_types!.includes('on_paper') ? t('Hand in on paper') : t('No submission') });
    const types = notOnline(a) ? [] : (a.submission_types ?? []).map((ty) => t(typeLabels[ty] ?? ty));
    if (types.length > 0) facts.push({ label: t('Submit via'), value: types.join(', ') });
    if (a.allowed_extensions && a.allowed_extensions.length > 0) facts.push({ label: t('File types'), value: a.allowed_extensions.join(', ') });
  }
  return (
    <ul className="mt-1.5 flex flex-wrap items-center gap-x-1 gap-y-1 text-sm text-muted">
      {facts.map((f, i) => (
        <li key={f.label ?? f.value} className="min-w-0 break-words">
          {f.label && <span className="text-muted">{f.label} </span>}
          <span className="font-medium text-label">{f.value}</span>
          {/* At the end, so a line never starts with one. */}
          {i < facts.length - 1 && <span aria-hidden="true" className="ml-1 text-faint">·</span>}
        </li>
      ))}
      {end && <li className="flex flex-wrap items-center gap-2">{end}</li>}
    </ul>
  );
}
