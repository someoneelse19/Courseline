import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { ModuleItem, Page } from '../api/types';
import { AssignmentList } from '../components/AssignmentList';
import { HtmlContent } from '../components/HtmlContent';
import { CourseIconShape, UiIcon } from '../components/icons';
import { Menu } from '../components/Menu';
import { PullDown } from '../components/PullDown';
import { Card, EmptyState, rowsClass, Spinner, FoldTitle, linkClass, EmptyCard, buttonClass, iconButtonClass, BackLink, pageTitleClass, stackClass, tapAreaClass, ErrorMessage, LoadError } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { usePull } from '../context/PullContext';
import { API_ONLY } from '../edition';
import { useAssignments, useCommunityNews, useCourse, useCourseColors, useCourseFiles, useCourseIcons, useDiscussions, useModules, usePages } from '../hooks/useCanvasData';
import { usePhone } from '../hooks/usePhone';
import { useCourseKinds, useFreshOnOpen, useHiddenCommunities } from '../lib/communities';
import { loadFailure } from '../lib/loadFailure';
import { Topic } from './CourseAnnouncementsPage';
import { UnitItems } from './CourseFilesPage';
import { t } from '../i18n';
import { useKept } from '../context/TrailContext';
import { OpenInCanvas } from '../components/OpenInCanvas';
import { SearchField } from '../components/SearchField';

// One community, on one page. A class is split into tabs (assignments, grades, files…) because each is a different job;
// a community is mostly read top to bottom: what it posted, what it keeps for you, where people talk. Sections it does
// not use are left out rather than shown empty, and there is no grade. The full course view stays one click away.

const NEWS_FIRST = 3;
const FILTER_FROM = 6;
const NO_HIDDEN: ReadonlySet<number> = new Set();

/** Still on its way: its section stands in its place, with a spinner. */
const loading = (q: { data?: unknown; error?: Error }) => q.data === undefined && !q.error;

const Waiting = ({ title }: { title: string }) => (
  <Card title={title}>
    <Spinner />
  </Card>
);

const time = (iso: string | null | undefined) => (iso ? Date.parse(iso) || 0 : 0);

function News({ courseId }: { courseId: number }) {
  const ids = useMemo(() => [courseId], [courseId]);
  const news = useCommunityNews(ids);
  const fresh = useFreshOnOpen(news.data, NO_HIDDEN);
  const [all, setAll] = useKept('news', false);
  const posts = news.data?.[0]?.posts;

  if (news.data && posts === null) return null; // not synced, or the school hides it: the page says so once, below
  return (
    <Card title={t('News')}>
      {!posts ? (
        <Spinner />
      ) : posts.length === 0 ? (
        <EmptyState>{t('No posts yet.')}</EmptyState>
      ) : (
        <>
          <ul className={rowsClass(3)}>
            {(all ? posts : posts.slice(0, NEWS_FIRST)).map((p) => (
              <Topic key={p.id} where={courseId} to={`/communities/${courseId}/announcements/${p.id}`} topic={p} fresh={!!fresh?.has(`${courseId}:${p.id}`)} />
            ))}
          </ul>
          {!all && posts.length > NEWS_FIRST && (
            <button onClick={() => setAll(true)} className={`mt-2 text-sm ${linkClass}`}>
              {t('Show all ({n})', { n: posts.length })}
            </button>
          )}
        </>
      )}
    </Card>
  );
}

type Group = { key: string; title: string; open: boolean } & ({ kind: 'page'; page: Page } | { kind: 'unit'; items: ModuleItem[] });

const matches = (text: string | undefined, needle: string) => !!text && text.toLocaleLowerCase().includes(needle);

/**
 * The community's home page, then its units and other pages, as one searchable list. `more`: some are still on their way.
 * `count`: how many there are, as far as is known.
 */
function Resources({ courseId, groups, count, more }: { courseId: number; groups: Group[]; count: number; more: boolean }) {
  const files = useCourseFiles(courseId);
  const fileById = useMemo(() => new Map((files.data ?? []).map((f) => [f.id, f])), [files.data]);
  const [query, setQuery] = useKept('search', '');
  const needle = query.trim().toLocaleLowerCase();

  // A group whose title matches stays whole; otherwise only its matching entries are kept.
  const shown = useMemo(() => {
    if (!needle) return groups;
    return groups.flatMap((g): Group[] => {
      if (matches(g.title, needle)) return [{ ...g, open: true }];
      if (g.kind === 'unit') {
        const items = g.items.filter((it) => it.type !== 'SubHeader' && matches(it.title, needle));
        return items.length ? [{ ...g, items, open: true }] : [];
      }
      return matches(g.page.body, needle) ? [{ ...g, open: true }] : [];
    });
  }, [groups, needle]);

  return (
    <Card title={t('Resources')}>
      {/* As soon as there are enough: coming later, it would push down the home page being read. */}
      {count >= FILTER_FROM && (
        <PullDown>
          <SearchField label={t('Search resources')} value={query} onChange={setQuery} className="mb-3" />
        </PullDown>
      )}
      {more && !shown.length ? null : shown.length === 0 ? (
        <EmptyState>{t('Nothing matches “{query}”.', { query: query.trim() })}</EmptyState>
      ) : (
        <div className={rowsClass(2)}>
          {shown.map((g) => (
            // Keyed on the search too, so a search opens what it found and clearing it restores the defaults.
            <details key={`${g.key}:${needle}`} open={g.open} className="py-2">
              <FoldTitle className="font-medium">{g.title}</FoldTitle>
              <div className="mt-2">
                {g.kind === 'page' ? (
                  g.page.body ? <HtmlContent html={g.page.body} /> : <EmptyState>{t('This page is empty.')}</EmptyState>
                ) : (
                  <UnitItems items={g.items} courseId={courseId} fileById={fileById} />
                )}
              </div>
            </details>
          ))}
        </div>
      )}
      {/* Under the home page only a line, as tall as the row that comes there. */}
      {more && (shown.length ? <p role="status" className="mt-2 border-t border-separator pt-2 text-sm text-muted">{t('Loading…')}</p> : <Spinner />)}
    </Card>
  );
}

/** Something to do with the community: a button, or a link with `to` (a page here) or `href` (Canvas). */
/** `rare`: in the … menu at every width, not a button of its own. */
type Action = { label: string; disabled?: boolean; rare?: boolean } & ({ onClick: () => void } | { to: string } | { href: string });

/**
 * Back, the community's banner in its color with its icon and name, then what can be done with it, as on a group's page. On
 * a phone only the banner: the way back is an arrow in it, and the actions are in a "…" menu.
 */
function Header({ courseId, name, actions }: { courseId: number; name: string; actions: Action[] }) {
  const colorOf = useCourseColors();
  const iconOf = useCourseIcons();
  const phone = usePhone();
  const navigate = useNavigate();
  const [menuAt, setMenuAt] = useState<HTMLElement | null>(null);
  const color = { backgroundColor: colorOf(courseId) };

  /** The … button and its menu: everything on a phone, what is rarely used elsewhere. */
  const more = (list: Action[], look: string) => (
    <>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={!!menuAt}
        aria-label={t('More actions')}
        title={t('More actions')}
        onClick={(e) => setMenuAt(e.currentTarget)}
        className={look}
      >
        <UiIcon name="more" className="h-5 w-5" />
      </button>
      {menuAt && (
        <Menu
          at={menuAt}
          label={t('More actions')}
          items={list
            .filter((a) => !a.disabled)
            .map((a) => ({
              label: a.label,
              onClick: 'onClick' in a ? a.onClick : 'to' in a ? () => navigate(a.to) : () => void window.open(a.href, '_blank', 'noopener,noreferrer'),
            }))}
          onClose={() => setMenuAt(null)}
        />
      )}
    </>
  );

  if (phone)
    return (
      <header className="mb-4 flex items-start gap-1 rounded-xl px-4 py-3 text-white" style={color}>
        <BackLink to="/communities" arrow="page" onColor>
          {t('Communities')}
        </BackLink>
        <h1 className={`min-w-0 flex-1 wrap-break-word ${pageTitleClass}`}>{name}</h1>
        {more(actions, `-my-0.5 -mr-2 inline-grid h-9 w-9 shrink-0 place-items-center rounded-md text-white hover:bg-white/20 ${tapAreaClass}`)}
      </header>
    );

  return (
    <header className="mb-6">
      <BackLink to="/communities">{t('Communities')}</BackLink>
      <div className="mt-1 flex items-center gap-3 rounded-xl px-4 py-5 text-white" style={color}>
        {/* White, as the name: in its own color it would not show on the banner, which is that color. */}
        <CourseIconShape iconKey={iconOf(courseId)} className="h-8 w-8 shrink-0 opacity-90" />
        <h1 className={`min-w-0 wrap-break-word ${pageTitleClass}`}>{name}</h1>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {actions.filter((a) => !a.rare).map((a) =>
          'onClick' in a ? (
            <button key={a.label} type="button" onClick={a.onClick} disabled={a.disabled} className={buttonClass()}>
              {a.label}
            </button>
          ) : 'to' in a ? (
            <Link key={a.label} to={a.to} className={buttonClass()}>
              {a.label}
            </Link>
          ) : (
            <OpenInCanvas key={a.label} href={a.href} button />
          ),
        )}
        {more(actions.filter((a) => a.rare), iconButtonClass())}
      </div>
    </header>
  );
}

export function CommunityPage() {
  const courseId = Number(useParams().courseId);
  const course = useCourse(courseId);
  const pages = usePages(courseId);
  const modules = useModules(courseId);
  const discussions = useDiscussions(courseId);
  const assignments = useAssignments(courseId);
  const news = useCommunityNews(useMemo(() => [courseId], [courseId]));
  const { hidden, setHidden } = useHiddenCommunities();
  const { setKind } = useCourseKinds();
  const navigate = useNavigate();
  const { source, baseUrl } = useAuth();
  const pull = usePull();

  // The home page first and open (it is usually the community's welcome and main links), then units, then pages. Only the
  // home page until both have come: the units go above the other pages.
  const more = loading(pages) || loading(modules);
  const groups = useMemo<Group[]>(() => {
    const list = pages.data ?? [];
    const toGroup = (p: Page, open: boolean): Group => ({ key: `page:${p.url ?? p.page_id}`, title: p.title ?? p.url ?? t('Untitled page'), open, kind: 'page', page: p });
    const home = list.filter((p) => p.front_page);
    if (more) return home.map((p) => toGroup(p, true));
    const units: Group[] = (modules.data ?? [])
      .filter((m) => (m.items ?? []).length > 0)
      .map((m) => ({ key: `unit:${m.id}`, title: m.name, open: false, kind: 'unit', items: m.items ?? [] }));
    return [...home.map((p) => toGroup(p, true)), ...units, ...list.filter((p) => !p.front_page).map((p) => toGroup(p, false))];
  }, [pages.data, modules.data, more]);

  const topics = useMemo(
    () => [...(discussions.data ?? [])].sort((a, b) => time(b.last_reply_at ?? b.posted_at) - time(a.last_reply_at ?? a.posted_at)),
    [discussions.data],
  );

  if (course.error) return <LoadError to="/communities" label={t('Communities')} error={course.error} onRetry={course.refetch} />;
  if (!course.data) return <Spinner />;

  const name = course.data.name ?? t('Course {id}', { id: courseId });
  const isHidden = hidden.has(courseId);
  const canSync = !API_ONLY && source === 'extension';
  // Each part may be missing (the school hides a tab, or nothing was synced). Wait until all have answered.
  const settled = ![pages, modules, discussions, assignments, news].some(loading);
  const hasNews = !!news.data?.[0]?.posts;
  const failed = [...[pages, modules, discussions, assignments].filter((q) => loadFailure(q.error)), ...(news.data?.[0]?.error ? [{ ...news, error: news.data[0].error }] : [])];
  const nothing = settled && !failed.length && !hasNews && groups.length === 0 && topics.length === 0 && !assignments.data?.length;

  const actions: Action[] = [
    ...(canSync ? [{ label: t('Sync'), disabled: pull.running, onClick: () => pull.syncCommunities([{ id: courseId, name }]) }] : []),
    { label: isHidden ? t('Show in feed') : t('Hide from feed'), rare: true, onClick: () => setHidden(courseId, !isHidden) },
    {
      label: t('Not a community'),
      rare: true,
      onClick: () => {
        setKind(courseId, 'class');
        navigate('/communities');
      },
    },
    { label: t('Open the course'), to: `/courses/${courseId}` },
    ...(baseUrl ? [{ label: t('Open in Canvas'), href: `${baseUrl}/courses/${courseId}` }] : []),
  ];

  return (
    <>
      <Header courseId={courseId} name={name} actions={actions} />

      {nothing ? (
        <EmptyCard>
          {canSync ? t('Nothing from this community has been synced yet. Sync it to read it here.') : t('This community has nothing to show yet.')}
        </EmptyCard>
      ) : (
        <div className={stackClass}>
          {/* First: what did load comes after it, and may not be all there is. */}
          {failed.length > 0 && <ErrorMessage error={failed[0].error!} onRetry={() => failed.forEach((q) => q.refetch())} busy={failed.some((q) => q.loading)} />}
          <News courseId={courseId} />
          {(more || groups.length > 0) && <Resources courseId={courseId} groups={groups} count={more ? (pages.data?.length ?? 0) : groups.length} more={more} />}
          {loading(discussions) && <Waiting title={t('Discussions')} />}
          {topics.length > 0 && (
            <Card title={t('Discussions')}>
              <ul className={rowsClass(3)}>
                {topics.map((topic) => (
                  <Topic key={topic.id} where={courseId} to={`/communities/${courseId}/discussions/${topic.id}`} topic={topic} />
                ))}
              </ul>
            </Card>
          )}
          {loading(assignments) && <Waiting title={t('Activities')} />}
          {!!assignments.data?.length && (
            <Card title={t('Activities')}>
              <AssignmentList assignments={assignments.data} />
            </Card>
          )}
        </div>
      )}
    </>
  );
}
