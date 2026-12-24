import { useMemo, type ReactNode, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import type { DiscussionTopic, Group } from '../api/types';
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
import { BackLink, buttonClass, Card, cardClass, EmptyState, ErrorMessage, PageTitle, rowsClass, Spinner, FoldTitle, Count, EmptyCard } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useCanStartDiscussion, useCourses, useGroup, useGroupAnnouncements, useGroupDiscussions, useGroupFiles, useGroupMembers, useGroupPages, useMyGroups } from '../hooks/useCanvasData';
import { useRecordVisit } from '../hooks/useRecordVisit';
import { formatDue } from '../lib/format';
import { splitGroups } from '../lib/groups';
import { PersonAvatar } from '../components/PersonAvatar';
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
        <div className="space-y-6">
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
  return (
    <ul className={rowsClass(2.5)}>
      {topics.map((topic) => {
        const replies = topic.discussion_subentry_count ?? 0;
        return (
          <li key={topic.id} className="py-2.5 text-sm">
            <Link to={`/groups/${groupId}/${kind}/${topic.id}`} className="font-medium hover:underline">
              {topic.title}
            </Link>
            <span className="ml-2 text-xs text-muted">
              {[topic.author?.display_name, topic.posted_at ? formatDue(topic.posted_at) : null, replies > 0 ? tn(replies, '{n} reply', '{n} replies') : null].filter(Boolean).join(' · ')}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** One section of the group page: nothing while it loads or when Canvas hides it, the empty note when it has nothing. */
function Section<T>({ title, query, empty, action, children }: { title: string; query: { data?: T[] | null; error?: Error | null; refetch: () => void }; empty: string; action?: ReactNode; children: (list: T[]) => ReactNode }) {
  if (query.error) return <Card title={title}><ErrorMessage error={query.error} onRetry={query.refetch} /></Card>;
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
  const announcements = useGroupAnnouncements(id, groupHas(group, 'announcements'));
  const discussions = useGroupDiscussions(id, groupHas(group, 'discussions'));
  const pages = useGroupPages(id, groupHas(group, 'pages'));
  const files = useGroupFiles(id, groupHas(group, 'files'));
  const members = useGroupMembers(id, groupHas(group, 'people'));
  const canStart = useCanStartDiscussion({ groupId: id }) && groupHas(group, 'discussions');
  const [writing, setWriting] = useState(false);
  const parts = [announcements, discussions, pages, files, members];
  const settled = parts.every((q) => q.data !== undefined || q.error);
  const nothing = settled && parts.every((q) => !q.error && !q.data);

  if (nothing) return <EmptyCard>{t('This group has nothing you can see here. Open it in Canvas.')}</EmptyCard>;
  return (
    <div className="space-y-6">
      {group.description && (
        <Card>
          <p className="whitespace-pre-line text-sm">{group.description}</p>
        </Card>
      )}
      <Section title={t('Announcements')} query={announcements} empty={t('No posts yet.')}>
        {(list) => <TopicRows groupId={id} kind="announcements" topics={list} />}
      </Section>
      <div>
        {writing && <DiscussionForm context={{ groupId: id }} onClose={() => setWriting(false)} />}
        <Section
          title={t('Discussions')}
          query={discussions}
          empty={t('No discussions yet.')}
          action={canStart && !writing && <AddButton label={t('New discussion')} inCard onClick={() => setWriting(true)} />}
        >
          {(list) => <ArrangedTopics topics={list}>{(shown) => <TopicRows groupId={id} kind="discussions" topics={shown} />}</ArrangedTopics>}
        </Section>
      </div>
      <Section title={t('Pages')} query={pages} empty={t('No pages yet.')} action={<NewPage where="group" id={id} />}>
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
      <Section title={t('Files')} query={files} empty={t('No files yet.')} action={<GroupFileUpload groupId={id} />}>
        {(list) => <FileRows files={list} />}
      </Section>
      <Section title={t('People')} query={members} empty={t('No people found.')}>
        {(list) => (
          <ul className={rowsClass(2)}>
            {list.map((m) => (
              <li key={m.id} className="flex items-center gap-2.5 py-2 text-sm">
                <PersonAvatar person={m} />
                <span className="min-w-0 flex-1 truncate font-medium">
                  {m.name}
                  {m.pronouns && <span className="ml-1.5 text-xs font-normal text-muted">({m.pronouns})</span>}
                </span>
                {group.course_id != null && (
                  <Link to={`/messages/new?context_id=course_${group.course_id}&user_id=${m.id}`} aria-label={t('Message {name}', { name: m.name })} className={buttonClass('secondary', 'xs')}>
                    {t('Message')}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
      {!settled && <Spinner />}
    </div>
  );
}

export function GroupPage() {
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
      <BackLink to="/groups">{t('Groups')}</BackLink>
      {source !== 'token' ? (
        <NeedsToken className="mt-3" />
      ) : group.error ? (
        <ErrorMessage error={group.error} onRetry={group.refetch} />
      ) : !group.data ? (
        <Spinner />
      ) : (
        <>
          <div className="mb-4 mt-1 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-2xl font-bold tracking-tight">{group.data.name}</h1>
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
                  {t('Course')}
                </Link>
              )}
              {baseUrl && (
                <OpenInCanvas href={`${baseUrl}/groups/${groupId}`} button />
              )}
            </span>
          </div>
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
