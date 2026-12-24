import { useMemo, type ReactNode } from 'react';
import type { DiscussionTopic } from '../api/types';
import { t } from '../i18n';
import { arrangeTopics, topicSearchText, type TopicOrder } from '../lib/discussions';
import { PullDown } from './PullDown';
import { Select } from './Select';
import { EmptyState, fieldClass } from './ui';
import { useKept } from '../context/TrailContext';

/** From how many topics a list offers search and sort. */
const TOOLS_FROM = 4;

/**
 * A list of discussions with a search box and an order above it (from four topics up; see arrangeTopics). `children`
 * renders the topics shown; when the search matches none, a note says so. The order starts as Canvas's own, latest
 * activity first, on every visit.
 */
export function ArrangedTopics<T extends DiscussionTopic>({ topics, children }: { topics: T[]; children: (shown: T[]) => ReactNode }) {
  const [query, setQuery] = useKept('topics', '');
  const [order, setOrder] = useKept<TopicOrder>('order', 'activity');
  // Each message is parsed once per list, not on every key the student types.
  const texts = useMemo(() => new Map(topics.map((topic) => [topic.id, topicSearchText(topic)])), [topics]);
  const shown = useMemo(() => arrangeTopics(topics, query, order, (topic) => texts.get(topic.id) ?? ''), [topics, query, order, texts]);
  return (
    <>
      {topics.length >= TOOLS_FROM && (
        <div className="mb-3 flex flex-wrap items-center gap-2 max-md:gap-0">
          <PullDown className="min-w-0 flex-1 max-md:mb-2 max-md:basis-full">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('Search discussions')}
              aria-label={t('Search discussions')}
              className={`w-full px-3 py-1.5 ${fieldClass}`}
            />
          </PullDown>
          <Select
            label={t('Sort discussions')}
            value={order}
            onChange={setOrder}
            options={[
              { value: 'activity', label: t('Recent activity') },
              { value: 'newest', label: t('Newest first') },
              { value: 'oldest', label: t('Oldest first') },
              { value: 'title', label: t('Title') },
            ]}
          />
        </div>
      )}
      {shown.length === 0 ? <EmptyState>{t('Nothing matches “{query}”.', { query: query.trim() })}</EmptyState> : children(shown)}
    </>
  );
}
