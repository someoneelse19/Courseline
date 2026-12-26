import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { isCut } from '../../api/cutList';
import type { Conversation } from '../../api/types';
import { UiIcon } from '../../components/icons';
import { PullDown } from '../../components/PullDown';
import { ErrorMessage, Spinner, linkClass } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { conversationsKey, useConversations, useLoadOlderConversations, useCourseColors, useCourses, useVisibleCourses } from '../../hooks/useCanvasData';
import { useNarrowList, usePhone } from '../../hooks/usePhone';
import { chatFaces, chatName, mergeFolders, listTime, otherPeople, peopleLabel, splitQuote, correspondents, MAIL_VIEWS, mailFilter, searchConversations, type MailView } from '../../lib/messages';
import { t } from '../../i18n';
import { ListFilter } from './ListFilter';
import type { RowSide } from '../../lib/swipeMotion';
import { SwipeRow } from './SwipeRow';
import { useBeingDeleted } from './undoDelete';
import { SearchField } from '../../components/SearchField';

// Messages: the list of conversations on the left, with its search and filter menu.

/** What the list shows: a folder, a course and a person to narrow it to, and a search over what is loaded. */
export interface ListChoice {
  view: MailView;
  courseId: number | null;
  personId: number | null;
  query: string;
}

/** The filter menu (folders, course, person): beside the search box, or in the top bar on a phone. */
export function ListFilterMenu({ choice, onChoice }: { choice: ListChoice; onChoice: (c: ListChoice) => void }) {
  const { source, user } = useAuth();
  const meId = user ? Number(user.id) : null;
  const { data: courses } = useVisibleCourses();
  // The person filter offers whoever the student has conversations with (from the unfiltered lists, already loaded).
  const inbox = useConversations('inbox');
  const sent = useConversations('sent');
  const people = useMemo(() => correspondents([...(inbox.data ?? []), ...(sent.data ?? [])], meId), [inbox.data, sent.data, meId]);
  const views = MAIL_VIEWS.filter((v) => source === 'token' || (v !== 'starred' && v !== 'archived' && v !== 'comments'));
  return <ListFilter choice={choice} onChoice={onChoice} views={views} courses={courses ?? []} people={people} />;
}

/** The search box and the filter menu, over the list. On a phone only the search, once the list is pulled down. */
export function ListControls({ choice, onChoice }: { choice: ListChoice; onChoice: (c: ListChoice) => void }) {
  const phone = usePhone();
  const narrow = useNarrowList();
  return (
    <PullDown className="border-b border-separator px-4 py-2">
      <div className="flex items-center gap-2">
        <SearchField label={t('Search messages')} short={narrow ? t('Search') : undefined} value={choice.query} onChange={(query) => onChoice({ ...choice, query })} className="min-w-0 flex-1" />
        {!phone && <ListFilterMenu choice={choice} onChoice={onChoice} />}
      </div>
    </PullDown>
  );
}

/**
 * The chosen folder. "All" is every conversation, received or sent, in one list (Canvas keeps two folders; texting
 * does not); the others are Canvas's own. A course or person narrows it on Canvas's side (`filter[]`); the search box
 * only looks through what is loaded.
 */
export function ConversationList({ openId, choice }: { openId: number | null; choice: ListChoice }) {
  const filter = useMemo(() => mailFilter(choice.courseId, choice.personId), [choice.courseId, choice.personId]);
  const all = choice.view === 'all';
  const mainScope = choice.view === 'all' || choice.view === 'comments' ? 'inbox' : choice.view; // comments: CommentList
  const main = useConversations(mainScope, filter);
  const sent = useConversations('sent', filter, all);
  const loadOlder = useLoadOlderConversations();
  const older = () => loadOlder([...(isCut(main.data) ? [conversationsKey(mainScope, filter)] : []), ...(all && isCut(sent.data) ? [conversationsKey('sent', filter)] : [])]);
  const { user, source } = useAuth();
  const meId = user ? Number(user.id) : null;
  // The one row swiped open (SwipeRow), if any.
  const [swiped, setSwiped] = useState<{ id: Conversation['id']; side: RowSide } | null>(null);
  const data = useMemo(
    () => (!all ? main.data : main.data && sent.data ? mergeFolders(main.data, sent.data) : main.data && sent.error ? main.data : undefined),
    [all, main.data, sent.data, sent.error],
  );
  const deleted = useBeingDeleted();
  const shown = useMemo(() => (data ? searchConversations(data, choice.query).filter((c) => !deleted.has(Number(c.id))) : undefined), [data, choice.query, deleted]);
  /** Closes the row swiped open, unless it is this one. */
  const closeOthers = (id?: Conversation['id']) => setSwiped((was) => (was && was.id !== id ? null : was));
  if (main.error) return <div className="p-4"><ErrorMessage error={main.error} onRetry={main.refetch} /></div>;
  if (!shown) return <Spinner />;
  if (all && sent.error && !shown.length) return <div className="p-4"><ErrorMessage error={sent.error} onRetry={sent.refetch} /></div>;
  if (shown.length === 0) return <p className="p-4 text-sm text-muted">{choice.query.trim() || filter.length ? t('No conversations match.') : t('No messages.')}</p>;
  return (
    <ul
      className="relative isolate min-h-0 flex-1 divide-y divide-separator overflow-y-auto pb-[var(--safe-bottom)]"
      onScroll={() => closeOthers()}
      // Pressing anywhere but on the open row closes it.
      onPointerDownCapture={(e) => swiped && !(e.target as Element).closest(`[data-conversation="${swiped.id}"]`) && setSwiped(null)}
    >
      {shown.map((c) => {
        const unread = c.workflow_state === 'unread';
        const active = c.id === openId;
        const people = otherPeople(c, meId, user?.name);
        return (
          <li key={c.id} data-conversation={c.id}>
            <SwipeRow
              conversation={c}
              name={chatName(c, people)}
              scope={mainScope}
              active={active}
              open={swiped?.id === c.id ? swiped.side : null}
              onOpen={(side) => (side ? setSwiped({ id: c.id, side }) : setSwiped((was) => (was?.id === c.id ? null : was)))}
              onGrab={() => closeOthers(c.id)}
              enabled={source === 'token'}
            >
            <Link
              to={`/messages/${c.id}`}
              aria-current={active ? 'page' : undefined}
              className={`${rowClass} ${active ? 'bg-accent-50 dark:bg-accent-950' : 'hover:bg-fill'}`}
            >
              {unread && <UnreadDot />}
              <Avatar name={chatFaces(people)} contextCode={c.context_code} />
              <span className="min-w-0 flex-1">
                {/* Named like a group chat: the subject, with who it is with underneath; with no subject, only who. */}
                <span className="flex items-baseline justify-between gap-2">
                  <span className={`truncate text-sm ${unread ? 'font-semibold' : 'font-medium'}`}>{chatName(c, people)}</span>
                  <span className="shrink-0 text-xs text-muted">{listTime(c.last_message_at)}</span>
                </span>
                {c.subject?.trim() && <span className={`block truncate text-xs ${unread ? 'font-semibold text-label' : 'text-muted'}`}>{peopleLabel(people)}</span>}
                <span className="flex items-center gap-2">
                  <span className="truncate text-xs text-muted">{splitQuote(c.last_message ?? '').text}</span>
                  {c.starred && <span title={t('Starred')} className="ml-auto shrink-0 text-amber-500"><UiIcon name="star" className="h-3 w-3 fill-current" /></span>}
                </span>
              </span>
            </Link>
            </SwipeRow>
          </li>
        );
      })}
      {isCut(data) && <LoadOlder loading={main.loading || (all && sent.loading)} onLoad={older} />}
    </ul>
  );
}

/**
 * The end of a folder Canvas has more of: the next 50 load when it scrolls into view (where the browser can tell),
 * or on a click. Only what is loaded is searched, which the button's place at the end makes plain.
 */
function LoadOlder({ loading, onLoad }: { loading: boolean; onLoad: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const load = useRef(onLoad);
  load.current = onLoad;
  useEffect(() => {
    const el = ref.current;
    if (!el || loading || typeof IntersectionObserver === 'undefined') return;
    const seen = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) load.current();
    });
    seen.observe(el);
    return () => seen.disconnect();
  }, [loading]);
  return (
    <li className="p-3 text-center">
      <button ref={ref} type="button" disabled={loading} onClick={onLoad} className={`text-sm font-medium disabled:opacity-60 ${linkClass}`}>
        {loading ? t('Loading…') : t('Load older conversations')}
      </button>
    </li>
  );
}

/** The course a conversation is about ("course_123" -> 123), or null for one with no course or a group. */
const courseOfContext = (code: string | undefined): number | null => {
  const m = /^course_(\d+)$/.exec(code ?? '');
  return m ? Number(m[1]) : null;
};

/** A row of the list: the left margin holds the unread dot (UnreadDot), so names line up read or not. */
export const rowClass = 'relative flex gap-3 py-3 pl-6 pr-4';

/** The unread mark in a row's left margin, level with the middle of the Avatar beside it, as in Apple's Messages. */
export function UnreadDot() {
  return (
    // As tall as the avatar, and starting where it does (the row's `py-3`).
    <span className="absolute left-2 top-3 flex h-9 items-center">
      <span role="img" aria-label={t('Unread')} className="h-2 w-2 rounded-full bg-accent-600 dark:bg-accent-400" />
    </span>
  );
}

/** Initials in a circle, filled with the color of the course the conversation is about (gray when it has none). */
export function Avatar({ name, contextCode }: { name: string; contextCode?: string }) {
  // Initials from the words that start with a letter ("Class 30 Oct." -> "CO").
  const initials = name.split(/\s+/).filter((w) => /^\p{L}/u.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
  const colorOf = useCourseColors();
  const { data: courses } = useCourses();
  const courseId = courseOfContext(contextCode);
  // Only a course of the student's own has a color; an old or unknown one stays gray.
  const color = courseId !== null && courses?.some((c) => c.id === courseId) ? colorOf(courseId) : null;
  return (
    <span
      aria-hidden
      style={color ? { backgroundColor: color } : undefined}
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${color ? 'text-white' : 'bg-fill-strong text-label'}`}
    >
      {initials}
    </span>
  );
}
