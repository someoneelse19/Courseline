// A row of the Grades page opened: the submission and its feedback in a box of limited height, and the labels that
// say what is new on a row.

import { useLayoutEffect, useRef, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import type { Assignment } from '../../api/types';
import { FeedbackCard, SubmissionCard } from '../../components/AssignmentFeedback';
import { NewPill } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useMySubmission } from '../../hooks/useCanvasData';
import { resolveNewGrade, useOpenFeedback, type NewFeedbackKind } from '../../hooks/useReadState';
import { t } from '../../i18n';

/** "New grade", "New feedback" (comments) or both, beside an assignment's name. */
export function NewLabels({ courseId, assignment, kind }: { courseId: number; assignment: Assignment; kind: NewFeedbackKind }) {
  return (
    <span className="inline-flex gap-1">
      {kind.grade === undefined && kind.canvas ? (
        <ResolvedGradeLabel courseId={courseId} assignmentId={assignment.id} canvas={kind.canvas} />
      ) : (
        kind.grade && <NewPill small dot={false}>{t('New grade')}</NewPill>
      )}
      {kind.comments && <NewPill small dot={false}>{t('New feedback')}</NewPill>}
    </span>
  );
}

/** Graded and with unread comments: whether the grade is new too takes the comments' times (one request, cached for the row's panel). */
function ResolvedGradeLabel({ courseId, assignmentId, canvas }: { courseId: number; assignmentId: number; canvas: NonNullable<NewFeedbackKind['canvas']> }) {
  const { user } = useAuth();
  const full = useMySubmission(courseId, assignmentId);
  return resolveNewGrade(full.data, user?.id, canvas) ? <NewPill small dot={false}>{t('New grade')}</NewPill> : null;
}

/** The height of the band at the foot of an opened row (h-16). */
const BAND_PX = 64;
const FOCUSABLE = 'a[href], button, input, select, textarea, summary, iframe, audio[controls], video[controls], [contenteditable="true"], [tabindex]:not([tabindex="-1"])';

/**
 * Makes every control in `box` that is cut off, or that sits under the band over its bottom `band` px, inert: Tab
 * skips it and nothing can click it, since it cannot be seen. Checked again whenever the box or what is in it changes
 * (the reply box appears once the submission has loaded, comments arrive, the window is resized).
 */
function useInertBelow(box: RefObject<HTMLElement | null>, band: number) {
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const cutoff = el.getBoundingClientRect().bottom - band;
      for (const c of el.querySelectorAll<HTMLElement>(FOCUSABLE)) {
        if (c.hasAttribute('data-band')) continue;
        c.inert = c.getBoundingClientRect().bottom > cutoff + 1;
      }
    };
    const sizes = new ResizeObserver(update);
    sizes.observe(el);
    for (const child of el.children) sizes.observe(child);
    const changes = new MutationObserver(update);
    changes.observe(el, { childList: true, subtree: true });
    update();
    return () => {
      sizes.disconnect();
      changes.disconnect();
    };
  }, [box, band]);
}

/**
 * An assignment opened on its row: your submission and the feedback on it, side by side (one above the other
 * under 980 px, in a taller box so that the reply box is still reached), in a box of limited height, and the way to the full assignment. The box does not scroll: what does not fit is cut off, and the rest is on the
 * assignment's page. Every panel ends the same way: a band at the bottom that fades the content out and is the link
 * ("View assignment" at its foot). The box keeps the band's height free under its content, so when everything fits
 * the band covers only that empty space (nothing is faded or made unclickable, the reply button included); when it does
 * not, the band lies over the cut-off part. The reply box (with a token) is always there, even where it is cut off,
 * but then inert (useInertBelow): nothing hidden under the band or below it can be clicked or tabbed to.
 * Opening it marks the feedback read.
 */
export function GradeRowDetails({ courseId, assignment: a }: { courseId: number; assignment: Assignment }) {
  const { source } = useAuth();
  const submission = useMySubmission(courseId, a.id);
  const { sub, newGrade, newCommentIds } = useOpenFeedback(courseId, a.id, submission, a.submission);
  const to = `/courses/${courseId}/assignments/${a.id}`;
  const box = useRef<HTMLDivElement>(null);
  useInertBelow(box, BAND_PX);
  return (
    // w-0 min-w-full: as wide as the table, without widening its columns (they would shift when a row opens).
    <div className="w-0 min-w-full">
      {/* pb-16: room for the band (h-16) under content that fits. overflow-clip, not hidden: a clipped box cannot be
          scrolled at all (not by focus, a drag that selects text, or a script), so what is cut off never slides up into
          view under the band. */}
      <div ref={box} className="relative max-h-[52rem] overflow-clip min-[980px]:max-h-[28rem] px-3 pb-16 pt-1">
        {/* grid-cols-1, not an automatic column: that one is as wide as the longest file name, and the box clips it. */}
        <div className="grid grid-cols-1 items-start gap-3 [overflow-wrap:anywhere] min-[980px]:grid-cols-2">
          <SubmissionCard assignment={a} submission={submission} sub={sub} newGrade={newGrade} />
          <FeedbackCard
            courseId={courseId}
            assignmentId={a.id}
            comments={sub?.submission_comments ?? []}
            newCommentIds={newCommentIds}
            readOnly={source === 'extension'}
            onSent={submission.refetch}
          />
        </div>
        {/* Hover darkens the band in both themes. */}
        <Link
          to={to}
          data-band
          className="absolute inset-x-0 bottom-0 flex h-16 items-end justify-center rounded-b-lg bg-linear-to-t from-surface-2 from-40% to-transparent pb-2.5 text-sm font-medium text-accent-600 hover:brightness-95 dark:text-accent-400 dark:hover:brightness-75"
        >
          {t('View assignment')}
        </Link>
      </div>
    </div>
  );
}
