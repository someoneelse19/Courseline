import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { t } from '../../i18n';
import { ErrorMessage, Spinner } from '../ui';
import { TODAY_TEXT } from '../Calendar/dayMark';
import { useMonthItems, usePhoneCalendar } from './CalendarContext';
import { dayText, ItemRow } from './ItemViews';
import { addMonths, monthOf } from './model';

/** One day's items, or a line saying it is free (under the month, and in the list on today). */
export function DayItemsList({ day }: { day: string }) {
  const { byDay, error, refetch, work } = useMonthItems(monthOf(day));
  const items = byDay.get(day) ?? [];
  if (error) return <div className="p-4"><ErrorMessage error={error} onRetry={refetch} /></div>;
  if (!work && !items.length) return <Spinner />;
  if (!items.length) return <p className="px-4 py-10 text-center text-lg text-faint">{t('No events')}</p>;
  return (
    <ul className="divide-y divide-separator">
      {items.map((i) => (
        <li key={i.key}>
          <ItemRow item={i} day={day} />
        </li>
      ))}
    </ul>
  );
}

/** The list goes this many months back and ahead. */
const FAR = 24;

/**
 * Every day with something on it, one after another, from `day` on. Months are added at both ends as the scroll nears
 * them; one that loads above what is on screen does not move it.
 */
export function ListView({ day, onDay }: { day: string; onDay: (day: string) => void }) {
  const area = useRef<HTMLDivElement>(null);
  const [span, setSpan] = useState({ from: 0, to: 1 });
  const home = useRef(monthOf(day)); // the months count from here
  const asked = useRef<string | null>(day);
  const tell = useRef(onDay);
  tell.current = onDay;
  const months = Array.from({ length: span.to - span.from + 1 }, (_, i) => addMonths(home.current, span.from + i));

  // Another day was asked for (Today): start again from it, unless it is where the list already is.
  const shown = useRef(day);
  useLayoutEffect(() => {
    if (day === shown.current) return;
    shown.current = day;
    asked.current = day;
    home.current = monthOf(day);
    setSpan({ from: 0, to: 1 });
  }, [day]);

  useEffect(() => {
    const el = area.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const heights = new WeakMap<Element, number>();
    let idle: ReturnType<typeof setTimeout> | undefined;

    const earlier = () => setSpan((s) => (s.from <= -FAR ? s : { ...s, from: s.from - 1 }));
    const later = () => setSpan((s) => (s.to >= FAR ? s : { ...s, to: s.to + 1 }));
    const toAsked = () => {
      const wanted = asked.current;
      if (!wanted) return;
      const to = [...el.querySelectorAll<HTMLElement>('[data-day]')].find((d) => d.dataset.day! >= wanted);
      if (to) el.scrollTop = to.offsetTop;
    };
    const grow = new ResizeObserver((entries) => {
      for (const { target } of entries) {
        const box = target as HTMLElement;
        const before = heights.get(box) ?? 0;
        heights.set(box, box.offsetHeight);
        if (!asked.current && box.offsetTop < el.scrollTop) el.scrollTop += box.offsetHeight - before;
      }
      toAsked();
      if (el.scrollHeight - el.clientHeight < 600) later();
    });
    const watch = () => {
      for (const box of el.querySelectorAll('[data-list-month]')) grow.observe(box);
    };
    const added = new MutationObserver(watch);
    added.observe(el, { childList: true });
    watch();

    const scroll = () => {
      if (el.scrollTop < 300 && !asked.current) earlier();
      if (el.scrollHeight - el.scrollTop - el.clientHeight < 600) later();
      clearTimeout(idle);
      idle = setTimeout(() => {
        if (asked.current) return;
        const top = [...el.querySelectorAll<HTMLElement>('[data-day]')].reverse().find((d) => d.offsetTop <= el.scrollTop + 4)?.dataset.day;
        if (top && top !== shown.current) {
          shown.current = top;
          tell.current(top);
        }
      }, 200);
    };
    // The student takes over: from here on, the list stays where they leave it.
    const take = () => (asked.current = null);
    el.addEventListener('scroll', scroll, { passive: true });
    el.addEventListener('touchstart', take, { passive: true });
    el.addEventListener('wheel', take, { passive: true });
    el.addEventListener('keydown', take);
    return () => {
      clearTimeout(idle);
      grow.disconnect();
      added.disconnect();
      el.removeEventListener('scroll', scroll);
      el.removeEventListener('touchstart', take);
      el.removeEventListener('wheel', take);
      el.removeEventListener('keydown', take);
    };
  }, []);

  return (
    <div ref={area} className="relative min-h-0 flex-1 overflow-y-auto pb-24">
      {months.map((m) => (
        <ListMonth key={m} month={m} />
      ))}
    </div>
  );
}

function ListMonth({ month }: { month: string }) {
  const { today } = usePhoneCalendar();
  const { byDay, work, error, refetch } = useMonthItems(month);
  const days = [...new Set([...byDay.keys(), ...(monthOf(today) === month ? [today] : [])])].filter((d) => monthOf(d) === month).sort();
  return (
    <div data-list-month={month} className="min-h-24">
      {error ? <div className="p-4"><ErrorMessage error={error} onRetry={refetch} /></div> : !work && <Spinner />}
      {!error && work && days.length === 0 && (
        <p data-day={`${month}-01`} className="px-4 py-6 text-center text-sm text-faint">
          {t('Nothing in {month}', { month: dayText(`${month}-01`, { month: 'long', year: 'numeric' }) })}
        </p>
      )}
      {(work ? days : []).map((d) => (
        <section key={d} data-day={d} aria-label={dayText(d, { weekday: 'long', month: 'long', day: 'numeric' })}>
          <h3 className={`sticky top-0 z-10 border-b border-separator bg-page px-4 py-1.5 text-[13px] font-semibold ${d === today ? TODAY_TEXT : 'text-muted'}`}>
            {d === today ? `${t('Today')} · ` : ''}
            {dayText(d, { weekday: 'long', month: 'long', day: 'numeric' })}
          </h3>
          <DayItemsList day={d} />
        </section>
      ))}
    </div>
  );
}
