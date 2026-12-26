import { useMemo, useRef, type ReactNode } from 'react';
import type { DiscussionTopic } from '../api/types';
import { t } from '../i18n';
import { arrangeTopics, topicSearchText, type TopicOrder } from '../lib/discussions';
import { PullDown } from './PullDown';
import { Select } from './Select';
import { EmptyState } from './ui';
import { useKept } from '../context/TrailContext';
import { usePhone } from '../hooks/usePhone';
import { SearchField } from './SearchField';

/** From how many topics a list offers search and sort. */
const TOOLS_FROM = 4;

/**
 * A list of discussions with a search box and an order above it (from four topics up; see arrangeTopics). `children`
 * renders the topics shown; when the search matches none, a note says so. The order starts as Canvas's own, latest
 * activity first, on every visit. On a phone the order comes after the list, which it then shows from its start.
 */
export function ArrangedTopics<T extends DiscussionTopic>({ topics, children }: { topics: T[]; children: (shown: T[]) => ReactNode }) {
  const [query, setQuery] = useKept('topics', '');
  const [order, setOrder] = useKept<TopicOrder>('order', 'activity');
  // Each message is parsed once per list, not on every key the student types.
  const texts = useMemo(() => new Map(topics.map((topic) => [topic.id, topicSearchText(topic)])), [topics]);
  const shown = useMemo(() => arrangeTopics(topics, query, order, (topic) => texts.get(topic.id) ?? ''), [topics, query, order, texts]);
  const phone = usePhone();
  const start = useRef<HTMLDivElement>(null);
  const tools = topics.length >= TOOLS_FROM;
  const sort = (
    <Select
      label={t('Sort discussions')}
      value={order}
      onChange={(o) => {
        setOrder(o);
        if (phone) start.current?.scrollIntoView?.({ block: 'start' });
      }}
      options={[
        { value: 'activity', label: t('Recent activity') },
        { value: 'newest', label: t('Newest first') },
        { value: 'oldest', label: t('Oldest first') },
        { value: 'title', label: t('Title') },
      ]}
    />
  );
  return (
    <>
      {tools && (
        // `scroll-mt`: clear of a course's tabs, which stay at the top.
        <div ref={start} className="flex flex-wrap items-center gap-2 max-md:scroll-mt-20 md:mb-3">
          <PullDown className="min-w-0 flex-1 max-md:mb-3">
            <SearchField label={t('Search discussions')} value={query} onChange={setQuery} />
          </PullDown>
          {!phone && sort}
        </div>
      )}
      {shown.length === 0 ? <EmptyState>{t('Nothing matches “{query}”.', { query: query.trim() })}</EmptyState> : children(shown)}
      {tools && phone && <div className="mt-4">{sort}</div>}
    </>
  );
}
