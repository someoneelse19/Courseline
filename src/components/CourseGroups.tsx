import { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import type { Group } from '../api/types';
import { useAuth } from '../context/AuthContext';
import { useCourseGroups, useMyGroups } from '../hooks/useCanvasData';
import { usePhone } from '../hooks/usePhone';
import { t, tn } from '../i18n';
import { MembershipButton } from './GroupTools';
import { navIcons } from './icons';
import { Card, chipClass, EmptyState, ErrorMessage, rowsClass, Spinner } from './ui';
import { OpenInCanvas } from './OpenInCanvas';

// courses-groups: the People tab's "Groups" view (token mode). The course's groups with their member counts, the
// student's own first and marked; each opens on Courseline's group page, and a self sign-up group can be joined or
// left from here (MembershipButton). Where Canvas does not list a course's groups
// to students (401/403/404), a short note links to Canvas's own groups page instead.

/** The student's own groups first, then by name. */
export function orderCourseGroups(groups: Group[], mine: ReadonlySet<number>): Group[] {
  return [...groups].sort((a, b) => Number(mine.has(b.id)) - Number(mine.has(a.id)) || a.name.localeCompare(b.name));
}

/** `slot`: a place on the line over the list, where a phone has how many there are; the switch beside it is the title. */
export function CourseGroups({ courseId, slot }: { courseId: number; slot?: HTMLElement | null }) {
  const phone = usePhone() && !!slot;
  const { baseUrl } = useAuth();
  const groups = useCourseGroups(courseId);
  const myGroups = useMyGroups();
  const mine = useMemo(() => new Set((myGroups.data ?? []).map((g) => g.id)), [myGroups.data]);
  const ordered = useMemo(() => orderCourseGroups(groups.data ?? [], mine), [groups.data, mine]);
  const canvasLink = baseUrl && (
    <OpenInCanvas href={`${baseUrl}/courses/${courseId}/groups`} inText />
  );

  const count = groups.data ? <span className="text-xs text-muted">{tn(groups.data.length, '{n} group', '{n} groups')}</span> : undefined;

  return (
    <Card title={phone ? undefined : t('Groups')} action={phone ? undefined : count}>
      {phone && createPortal(count, slot!)}
      {groups.error ? (
        <ErrorMessage error={groups.error} onRetry={groups.refetch} />
      ) : groups.data === undefined ? (
        <Spinner />
      ) : groups.data === null ? (
        <p className="text-sm text-muted">
          {t('Canvas does not list this course’s groups to students.')} {canvasLink}
        </p>
      ) : ordered.length === 0 ? (
        <EmptyState>{t('This course has no groups.')}</EmptyState>
      ) : (
        <ul className={rowsClass(2.5)}>
          {ordered.map((g) => (
            <li key={g.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
              <Link to={`/groups/${g.id}`} className="flex min-w-0 flex-1 items-center gap-3 text-sm hover:underline">
                <span className="text-muted">{navIcons.groups}</span>
                <span className="min-w-0 flex-1 truncate font-medium">{g.name}</span>
                {mine.has(g.id) && <span className={chipClass}>{t('Your group')}</span>}
                {g.members_count != null && <span className="shrink-0 text-xs tabular-nums text-muted">{tn(g.members_count, '{n} member', '{n} members')}</span>}
              </Link>
              <MembershipButton group={g} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
