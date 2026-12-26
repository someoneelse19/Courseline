import { useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import type { DiscussionTopic, Group, GroupMember } from '../api/types';
import { ArrangedTopics } from '../components/ArrangedTopics';
import { FileRows } from '../components/FileRows';
import { GroupFileUpload, MembershipButton } from '../components/GroupTools';
import { DiscussionForm } from '../components/NewDiscussion';
import { NewGroup } from '../components/NewGroup';
import { NewPage } from '../components/NewPage';
import { PageTools } from '../components/PageTools';
import { CutNote } from '../components/CutNote';
import { HtmlContent } from '../components/HtmlContent';
import { navIcons } from '../components/icons';
import { usePhone } from '../hooks/usePhone';
import { BackLink, BackRow, buttonClass, Card, cardClass, EmptyState, ErrorMessage, PageTitle, rowsClass, Spinner, FoldTitle, Count, EmptyCard, pageTitleClass, rowLinkClass, stackClass, LoadError } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useCanStartDiscussion, useCourses, useGroup, useGroupAnnouncements, useGroupDiscussions, useGroupFiles, useGroupMembers, useGroupPages, useMyGroups } from '../hooks/useCanvasData';
import { useRecordVisit } from '../hooks/useRecordVisit';
import { splitGroups } from '../lib/groups';
import { MessagePersonLink } from '../components/MessagePersonLink';
import { PersonAvatar } from '../components/PersonAvatar';
import { PersonCard } from '../components/PersonCard';
import { Topic } from './CourseAnnouncementsPage';
import { t, tn } from '../i18n';
import { useLeaveTo } from '../context/TrailContext';
import { AddButton } from '../components/AddButton';
import { OpenInCanvas } from '../components/OpenInCanvas';

// Student groups (project teams, study groups, an account-wide club): /groups lists them, /groups/:groupId shows one
// on a single page, modelled on a community's: its announcements, discussions, pages, files and people, each only when
// the group's Canvas menu has it (include[]=tabs) and Canvas lets the student read it. Posts open on their own page at
// /groups/:groupId/announcements/:topicId and …/discussions/:topicId. Token mode only. The student can start a discussion
// (where Canvas lets them), add files, write pages and edit the ones the group lets members edit (NewPage, PageTools), write to the whole
// group, join or leave a self sign-up group (GroupTools), and start a group of the whole school (NewGroup).

/** Whether the group's Canvas menu shows a section (every section, when Canvas did not send the menu). */
export function groupHas(group: Pick<Group, 'tabs'>, tab: string): boolean {
  return !group.tabs || group.tabs.some((x) => x.id === tab && !x.hidden);
}

function NeedsToken({ className }: { className?: string }) {
  return <EmptyCard className={className}>{t('Groups need a Canvas access token.')}</EmptyCard>;
}

function GroupCard({ group, courseName }: { group: Group; courseName?: string }) {
  return (
    <Link to={`/groups/${group.id}`} className={`block p-4 transition-colors hover:tint ${cardClass}`}>
      <h3 className="flex items-center gap-2 font-semibold">
        <span className="text-muted">{navIcons.groups}</span>
        <span className="truncate">{group.name}</span>
      </h3>
      <p className="truncate text-xs text-muted">
        {[courseName ?? group.context_name, group.members_count != null ? tn(group.members_count, '{n} member', '{n} members') : null].filter(Boolean).join(' · ')}
      </p>
    </Link>
  );
}

export function GroupsPage() {
  const { source } = useAuth();
  const groups = useMyGroups();
  const courses = useCourses();
  const courseName = useMemo(() => new Map((courses.data ?? []).map((c) => [c.id, c.name])), [courses.data]);
  const { current, past } = useMemo(() => splitGroups(groups.data ?? [], new Set((courses.data ?? []).map((c) => c.id))), [groups.data, courses.data]);

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-x-3">
        <PageTitle>{t('Groups')}</PageTitle>
        {source === 'token' && <NewGroup />}
      </div>
      {source !== 'token' ? (
        <NeedsToken />
      ) : groups.error ? (
        <ErrorMessage error={groups.error} onRetry={groups.refetch} />
      ) : !groups.data ? (
        <Spinner />
      ) : groups.data.length === 0 ? (
        <EmptyCard>{t('You are not in any groups.')}</EmptyCard>
      ) : (
        <div className={stackClass}>
          {current.length > 0 && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {current.map((g) => (
                <GroupCard key={g.id} group={g} courseName={g.course_id != null ? courseName.get(g.course_id) : undefined} />
              ))}
            </div>
          )}
          {past.length > 0 && (
            <details open={current.length === 0}>
              <FoldTitle className="text-sm font-semibold text-muted">
                {t('Past groups')}
                <Count n={past.length} />
              </FoldTitle>
              <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {past.map((g) => (
                  <GroupCard key={g.id} group={g} />
                ))}
              </div>
            </details>
          )}
        </div>
      )}
    </>
  );
}

function TopicRows({ groupId, kind, topics }: { groupId: number; kind: 'announcements' | 'discussions'; topics: DiscussionTopic[] }) {
  const where = useMemo(() => ({ groupId }), [groupId]);
  return (
    <ul className={rowsClass(3)}>
      {topics.map((topic) => (
        <Topic key={topic.id} where={where} to={`/groups/${groupId}/${kind}/${topic.id}`} topic={topic} />
      ))}
    </ul>
  );
}

/** The group's people, as in a course's People: with a course, a name opens the profile card, and there is a Message button. */
function PeopleRows({ courseId, people }: { courseId: number | null; people: GroupMember[] }) {
  const { user } = useAuth();
  const [card, setCard] = useState<GroupMember | null>(null);
  const isMe = (m: GroupMember) => m.id === user?.id;
  const nameOf = (m: GroupMember) => (
    <>
      {m.name}
      {m.pronouns && <span className="ml-1.5 text-xs font-normal text-muted">({m.pronouns})</span>}
      {isMe(m) && <span className="ml-1.5 text-xs font-normal text-muted">({t('you')})</span>}
    </>
  );
  return (
    <>
      <ul className={rowsClass(2)}>
        {people.map((m) => (
          <li key={m.id} className="relative flex items-center gap-2.5 py-2 text-sm">
            <PersonAvatar person={m} />
            <span className="min-w-0 flex-1">
              {courseId != null ? (
                <button type="button" onClick={() => setCard(m)} aria-label={t('Open the profile of {name}', { name: m.name })} className={`block max-w-full truncate text-left font-medium hover:underline ${rowLinkClass}`}>
                  {nameOf(m)}
                </button>
              ) : (
                <span className="block truncate font-medium">{nameOf(m)}</span>
              )}
            </span>
            {courseId != null && !isMe(m) && <MessagePersonLink courseId={courseId} person={m} />}
          </li>
        ))}
      </ul>
      {card && courseId != null && <PersonCard person={{ ...card, pronouns: card.pronouns ?? undefined }} courseId={courseId} self={isMe(card)} onClose={() => setCard(null)} />}
    </>
  );
}

/**
 * One section of the group page: its title and a spinner while it loads, so that it keeps its place; nothing when the group's
 * menu leaves it out (`on`) or Canvas refuses it; the empty note when it has nothing.
 */
function Section<T>({ title, on, query, empty, action, children }: { title: string; on: boolean; query: { data?: T[] | null; error?: Error | null; refetch: () => void }; empty: string; action?: ReactNode; children: (list: T[]) => ReactNode }) {
  if (query.error) return <Card title={title}><ErrorMessage error={query.error} onRetry={query.refetch} /></Card>;
  if (on && query.data === undefined) return <Card title={title}><Spinner /></Card>;
  if (!query.data) return null;
  return (
    <Card title={title} action={action}>
      {query.data.length === 0 ? <EmptyState>{empty}</EmptyState> : children(query.data)}
      <CutNote list={query.data} />
    </Card>
  );
}

function GroupSections({ group }: { group: Group }) {
  const id = group.id;
  const on = (tab: string) => groupHas(group, tab);
  const announcements = useGroupAnnouncements(id, on('announcements'));
  const discussions = useGroupDiscussions(id, on('discussions'));
  const pages = useGroupPages(id, on('pages'));
  const files = useGroupFiles(id, on('files'));
  const members = useGroupMembers(id, on('people'));
  const canStart = useCanStartDiscussion({ groupId: id }) && on('discussions');
  const [writing, setWriting] = useState(false);
  const parts = [announcements, discussions, pages, files, members];
  const settled = parts.every((q) => q.data !== undefined || q.error);
  const nothing = settled && parts.every((q) => !q.error && !q.data);

  if (nothing) return <EmptyCard>{t('This group has nothing you can see here. Open it in Canvas.')}</EmptyCard>;
  return (
    <div className={stackClass}>
      {group.description && (
        <Card>
          <p className="whitespace-pre-line text-sm">{group.description}</p>
        </Card>
      )}
      <Section title={t('Announcements')} on={on('announcements')} query={announcements} empty={t('No posts yet.')}>
        {(list) => <TopicRows groupId={id} kind="announcements" topics={list} />}
      </Section>
      <div>
        {writing && <DiscussionForm context={{ groupId: id }} onClose={() => setWriting(false)} />}
        <Section
          title={t('Discussions')}
          on={on('discussions')}
          query={discussions}
          empty={t('No discussions yet.')}
          action={canStart && !writing && <AddButton label={t('New discussion')} inCard onClick={() => setWriting(true)} />}
        >
          {(list) => <ArrangedTopics topics={list}>{(shown) => <TopicRows groupId={id} kind="discussions" topics={shown} />}</ArrangedTopics>}
        </Section>
      </div>
      <Section title={t('Pages')} on={on('pages')} query={pages} empty={t('No pages yet.')} action={<NewPage where="group" id={id} />}>
        {(list) => (
          <div className={rowsClass(2)}>
            {list.map((p) => (
              <details key={p.url ?? p.page_id} open={!!p.front_page} className="py-2">
                <FoldTitle className="font-medium">{p.title ?? p.url ?? t('Untitled page')}</FoldTitle>
                <div className="mt-2">
                  <PageTools where="group" id={id} page={p} />
                  {p.body ? <HtmlContent html={p.body} /> : <EmptyState>{t('This page is empty.')}</EmptyState>}
                </div>
              </details>
            ))}
          </div>
        )}
      </Section>
      <Section title={t('Files')} on={on('files')} query={files} empty={t('No files yet.')} action={<GroupFileUpload groupId={id} />}>
        {(list) => <FileRows files={list} />}
      </Section>
      <Section title={t('People')} on={on('people')} query={members} empty={t('No people found.')}>
        {(list) => <PeopleRows courseId={group.course_id ?? null} people={list} />}
      </Section>
    </div>
  );
}

export function GroupPage() {
  const phone = usePhone();
  const groupId = Number(useParams().groupId);
  const leave = useLeaveTo();
  // Just made, with invitations that did not go out (components/NewGroup.tsx).
  const uninvited = (useLocation().state as { uninvited?: string[] } | null)?.uninvited;
  const { source, baseUrl } = useAuth();
  const group = useGroup(groupId);
  const courses = useCourses();
  const courseName = group.data?.course_id != null ? courses.data?.find((c) => c.id === group.data!.course_id)?.name : undefined;
  useRecordVisit(group.data?.name, courseName);

  return (
    <>
      {(source !== 'token' || (!group.data && !group.error)) && <BackLink to="/groups">{t('Groups')}</BackLink>}
      {source !== 'token' ? (
        <NeedsToken className="mt-3" />
      ) : group.error ? (
        <LoadError to="/groups" label={t('Groups')} error={group.error} onRetry={group.refetch} />
      ) : !group.data ? (
        <Spinner />
      ) : (
        <>
          <BackRow to="/groups" label={t('Groups')} size="page">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3 md:mt-1">
              <div className="min-w-0">
                <h1 className={pageTitleClass}>{group.data.name}</h1>
                <p className="mt-1 text-sm text-muted">
                  {[courseName ?? group.data.context_name, group.data.members_count != null ? tn(group.data.members_count, '{n} member', '{n} members') : null]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <span className="flex flex-wrap items-center gap-2">
                <MembershipButton group={group.data} onLeft={() => leave('/groups')} />
                <Link to={`/messages/new?group=${groupId}${group.data.course_id != null ? `&context_id=course_${group.data.course_id}` : ''}`} className={buttonClass()}>
                  {t('Message the group')}
                </Link>
                {group.data.course_id != null && (
                  <Link to={`/courses/${group.data.course_id}`} className={buttonClass()}>
                    {/* The short word on a phone keeps the buttons on one row. */}
                    {phone ? t('Course') : t('Open the course')}
                  </Link>
                )}
                {baseUrl && (
                  <OpenInCanvas href={`${baseUrl}/groups/${groupId}`} button />
                )}
              </span>
            </div>
          </BackRow>
          {uninvited && (
            <p role="alert" className="mb-4 rounded-md bg-fill px-3 py-2 text-sm">
              {t('The group was made, but Canvas did not send the invitations to: {list}', { list: uninvited.join(', ') })}
            </p>
          )}
          <GroupSections key={groupId} group={group.data} />
        </>
      )}
    </>
  );
}
