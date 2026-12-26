import { useEffect, useId, useRef, useState } from 'react';
import { buttonClass, Card, EmptyState, ErrorMessage, fieldClass, iconButtonClass, MoveButtons, rowsClass, Spinner, linkClass } from '../../components/ui';
import { useCourseFilter } from '../../context/CourseFilterContext';
import { CourseIconShape } from '../../components/icons';
import { NICKNAME_MAX, useCourseStyles } from '../../context/CourseStyleContext';
import { useLeaving } from '../../context/TrailContext';
import { holdInPlace, useDragReorder } from '../../hooks/useDragReorder';
import { usePhone } from '../../hooks/usePhone';
import { useCourseColors, useCourseIcons, useCourses, useVisibleCourses } from '../../hooks/useCanvasData';
import { COURSE_ICON_KEYS, COURSE_ICON_LABELS } from '../../lib/courseIcons';
import { COURSE_COLORS } from '../../lib/courseColor';
import { t } from '../../i18n';
import { UiIcon } from '../../components/icons';
import { CanvasSyncControls, useCanvasSync } from './CanvasSync';
import { CANVAS_NICKNAME_MAX } from '../../lib/courseSync';
import { SearchField } from '../../components/SearchField';

// Settings → Courses: which courses show, and their order, nicknames, colors and icons.

export function CoursePicker() {
  const { data, error, refetch } = useCourses(); // full list, unfiltered
  const { selected, setSelected } = useCourseFilter();
  const [query, setQuery] = useState('');

  if (error) return <ErrorMessage error={error} onRetry={refetch} />;
  if (!data) return <Spinner />;

  const checked = (id: number) => selected === null || selected.has(id);
  const current = new Set(selected ?? data.map((c) => c.id));

  const toggle = (id: number) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  const q = query.trim().toLowerCase();
  const shown = data.filter((c) => !q || `${c.name} ${c.original_name ?? ''} ${c.course_code ?? ''} ${c.term?.name ?? ''}`.toLowerCase().includes(q));
  const count = data.filter((c) => checked(c.id)).length;

  const btn = buttonClass();

  return (
    <Card title={t('Choose your courses')}>
      <p className="-mt-1 mb-3 text-sm text-muted">
        {t('Only ticked courses show on the dashboard and in the lists. New ones are ticked for you.')}
      </p>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <SearchField label={t('Search courses')} value={query} onChange={setQuery} className="min-w-0 flex-1 max-lg:basis-full" />
          {/* Select all / none act on the search results, so you can bulk-pick e.g. a term. */}
          <button className={btn} onClick={() => setSelected([...current, ...shown.map((c) => c.id)])}>
            {q ? t('Select matching') : t('Select all')}
          </button>
          <button className={btn} onClick={() => { const drop = new Set(shown.map((c) => c.id)); setSelected([...current].filter((id) => !drop.has(id))); }}>
            {q ? t('Clear matching') : t('Clear all')}
          </button>
          <button className={btn} onClick={() => setSelected(null)}>
            {t('Show everything')}
          </button>
        </div>

        <p className="mb-2 text-xs text-muted">
          {t('{count} of {total} selected', { count, total: data.length })}
        </p>

        {shown.length === 0 ? (
          <EmptyState>{t('No courses match.')}</EmptyState>
        ) : (
          <ul className={rowsClass(2.5)}>
            {shown.map((c) => (
              <li key={c.id}>
                <label className="flex cursor-pointer items-center gap-3 py-2.5">
                  <input type="checkbox" checked={checked(c.id)} onChange={() => toggle(c.id)} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{c.name}</span>
                    <span className="block truncate text-xs text-muted">
                      {[c.course_code, c.term?.name].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
    </Card>
  );
}

/**
 * A course's nickname: shown everywhere in place of Canvas's name, kept in this browser. Saved when the field is left,
 * also with the page (a field that goes with it gets no blur; not when the sign-in ends), or Enter is pressed (Escape puts back what was saved);
 * blank goes back to Canvas's name.
 */
export function NicknameField({ nickname, canvasName, max, onSave }: { nickname: string; canvasName: string; max: number; onSave: (value: string) => void }) {
  const id = useId();
  const [value, setValue] = useState(nickname);
  useEffect(() => setValue(nickname), [nickname]);
  const save = () => {
    if (value.trim() !== nickname) onSave(value);
  };
  useLeaving(save);
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-muted">
        {t('Nickname')}
      </label>
      <div className="mt-1 flex items-center gap-2">
        <input
          id={id}
          type="text"
          value={value}
          maxLength={max}
          placeholder={canvasName}
          onChange={(e) => setValue(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save();
            if (e.key === 'Escape') setValue(nickname);
          }}
          className={`w-full max-w-sm px-2.5 py-1.5 placeholder:text-faint ${fieldClass}`}
        />
        {nickname && (
          <button type="button" onClick={() => onSave('')} className={`shrink-0 text-xs ${linkClass}`}>
            {t('Use Canvas’s name')}
          </button>
        )}
      </div>
    </div>
  );
}

export function CourseStylePicker() {
  const { data, error, refetch } = useVisibleCourses(); // only the courses chosen above, in the user's order
  const { styles, setStyle, reset, setNickname } = useCourseStyles();
  const { order, setOrder } = useCourseFilter();
  const sync = useCanvasSync();
  const colorOf = useCourseColors();
  const iconOf = useCourseIcons();
  const phone = usePhone();
  const [open, setOpen] = useState<number | null>(null);
  // Puts one course at position `to` among the ones listed here; courses not selected keep their saved places after them.
  const place = (id: number, to: number) => {
    const ids = (data ?? []).map((c) => c.id).filter((x) => x !== id);
    ids.splice(Math.max(0, Math.min(to, ids.length)), 0, id);
    setOrder([...ids, ...(order ?? []).filter((x) => !ids.includes(x))]);
    sync.order(ids);
  };
  const move = (from: number, to: number) => data && place(data[from].id, to);
  const drag = useDragReorder<HTMLOListElement>(data?.length ?? 0, move, { gap: 2, onStart: () => setOpen(null) }); // the drop line is 2 px outside its row

  // On a phone the page moves with a course its arrow moved, so a second tap finds the arrow where it was. Where the page
  // cannot scroll that far, for a moment a tap in the same place counts as the same arrow, and no other reaches the list.
  const [slip, setSlip] = useState<{ id: number; by: number } | null>(null);
  const tap = useRef({ x: 0, y: 0 });
  useEffect(() => {
    if (!slip) return;
    const timer = setTimeout(() => setSlip(null), 800);
    return () => clearTimeout(timer);
  }, [slip]);
  const step = (id: number, by: number) => {
    const to = (data ?? []).findIndex((c) => c.id === id) + by;
    const row = drag.listRef.current?.children[to - by] as HTMLElement;
    const off = !phone ? place(id, to) : holdInPlace(row, () => place(id, to));
    if (slip || (off && Math.abs(off) > 1)) setSlip({ id, by });
  };

  if (error) return <ErrorMessage error={error} onRetry={refetch} />;
  if (!data) return <Spinner />;

  const swatch = (on: boolean) =>
    `h-7 w-7 rounded-full ring-offset-2 ring-offset-surface-2 ${on ? 'ring-2 ring-label' : 'hover:ring-2 hover:ring-faint'}`;

  return (
    <Card
      title={t('Course order, names, colors and icons')}
      action={
        order && (
          <button type="button" onClick={() => setOrder(null)} className={buttonClass()}>
            {t('Reset order')}
          </button>
        )
      }
    >
      <p className="-mt-1 mb-3 text-sm text-muted">
        {phone
          ? t('Drag a course to change the order. Open it to move it with arrows, or for a nickname, a color or an icon.')
          : t('Drag a course or use its arrows to change the order. Open it for a nickname, a color or an icon.')}
      </p>
      <CanvasSyncControls sync={sync} courseIds={data.map((c) => c.id)} />
      {data.length === 0 && <EmptyState>{t('No courses selected. Tick some under “Choose your courses”.')}</EmptyState>}
      <div
        className="touch-manipulation"
        onMouseDown={(e) => e.target === e.currentTarget && slip && e.preventDefault()} // the arrow keeps the focus
        onClick={(e) => {
          if (e.target !== e.currentTarget) tap.current = { x: e.clientX, y: e.clientY };
          else if (slip && Math.hypot(e.clientX - tap.current.x, e.clientY - tap.current.y) < 24) step(slip.id, slip.by);
        }}
      >
      <ol ref={drag.listRef} className={`space-y-1 [overflow-anchor:none] ${slip ? 'pointer-events-none' : ''}`}>
        {data.map((c, i) => {
          const name = c.name ?? c.course_code ?? `Course ${c.id}`;
          const color = colorOf(c.id);
          const isOpen = open === c.id;
          const { dragging, dropBefore, dropAfter, offset, lineShift } = drag.rowState(i);
          // The school's names often end with the course code already; then it is not repeated underneath. Nor is
          // Canvas's placeholder term.
          const term = c.term?.name && c.term.name !== 'Default Term' ? c.term.name : null;
          // A nicknamed course shows Canvas's name underneath instead (the code is usually in it).
          const detail = c.original_name
            ? [c.original_name, term].filter(Boolean).join(' · ')
            : [c.course_code && !name.includes(c.course_code) ? c.course_code : null, term].filter(Boolean).join(' · ');
          // On a phone the arrows are in what the pencil opens, so the row's width is the name's.
          const arrows = (
            <MoveButtons
              name={name}
              keepFocus={phone}
              onUp={i === 0 ? undefined : () => step(c.id, -1)}
              onDown={i === data.length - 1 ? undefined : () => step(c.id, 1)}
            />
          );
          return (
            <li
              key={c.id}
              data-reorder-row=""
              className={`relative rounded-lg ${isOpen ? 'bg-surface-2' : ''} ${dragging ? 'z-10' : ''}`}
            >
              {(dropBefore || dropAfter) && (
                <span aria-hidden style={{ translate: `0 ${lineShift}px` }} className={`pointer-events-none absolute inset-x-2 z-20 h-0.5 rounded-full bg-accent-500 ${dropBefore ? '-top-0.5' : '-bottom-0.5'}`} />
              )}
              {/* What follows the pointer is inside the row, which keeps its place (useDragReorder). */}
              <div style={dragging ? { translate: `0 ${offset}px` } : undefined} className={`group flex items-center gap-2 rounded-lg py-1.5 pr-1.5 pl-1 ${dragging ? 'bg-surface opacity-90 shadow-lg' : 'hover:bg-fill'}`}>
                {data.length > 1 && (
                  <button
                    type="button"
                    {...drag.handlers(i)}
                    data-drag-handle=""
                    aria-label={t('Drag {name} to reorder', { name })}
                    title={t('Drag to reorder, or Alt+Arrow keys')}
                    className={`${iconButtonClass('sm')} cursor-grab touch-none select-none [-webkit-touch-callout:none] active:cursor-grabbing pointer-coarse:-ml-3`}
                  >
                    <UiIcon name="grip" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(isOpen ? null : c.id)}
                  aria-expanded={isOpen}
                  aria-label={phone ? t('Change the order, name, color and icon of {name}', { name }) : t('Change the name, color and icon of {name}', { name })}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-md text-left"
                >
                  <span style={{ color, backgroundColor: `${color}26` }} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg">
                    <CourseIconShape iconKey={iconOf(c.id)} className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{name}</span>
                    {detail && <span className="block truncate text-xs text-muted">{detail}</span>}
                  </span>
                  <UiIcon
                    name="pencil"
                    className={`h-3.5 w-3.5 text-faint ${isOpen ? '' : 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100'}`}
                  />
                </button>
                {!phone && arrows}
              </div>
              {isOpen && (
                <div className="space-y-3 px-3 pt-1 pb-3 sm:pl-14">
                  {phone && data.length > 1 && (
                    <div className="flex items-center justify-between text-xs font-medium text-muted">
                      {t('Order')}
                      {arrows}
                    </div>
                  )}
                  <NicknameField
                    nickname={styles[c.id]?.nickname ?? ''}
                    canvasName={c.original_name ?? name}
                    max={sync.on ? CANVAS_NICKNAME_MAX : NICKNAME_MAX}
                    onSave={(v) => {
                      setNickname(c.id, v);
                      sync.nickname(c.id, v);
                    }}
                  />
                  <div role="group" aria-label={t('Color for {name}', { name })} className="flex flex-wrap items-center gap-2">
                    {COURSE_COLORS.map((hex, n) => (
                      <button
                        key={hex}
                        type="button"
                        title={t('Color {n}', { n: n + 1 })}
                        aria-label={t('Color {n}', { n: n + 1 })}
                        aria-pressed={color === hex}
                        onClick={() => {
                          setStyle(c.id, { color: hex });
                          sync.color(c.id, hex);
                        }}
                        style={{ backgroundColor: hex }}
                        className={swatch(color === hex)}
                      />
                    ))}
                    {/* Any other color: the browser's own picker, under a rainbow swatch. */}
                    <label
                      title={t('Custom color')}
                      style={{ background: COURSE_COLORS.includes(color) ? 'conic-gradient(#ef4444, #eab308, #22c55e, #06b6d4, #3b82f6, #a855f7, #ef4444)' : color }}
                      className={`relative cursor-pointer ${swatch(!COURSE_COLORS.includes(color))}`}
                    >
                      <input
                        type="color"
                        aria-label={t('Custom color')}
                        value={color}
                        onChange={(e) => {
                          setStyle(c.id, { color: e.target.value });
                          sync.color(c.id, e.target.value);
                        }}
                        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                      />
                    </label>
                  </div>
                  <div role="group" aria-label={t('Icons')} className="flex flex-wrap gap-1.5">
                    {COURSE_ICON_KEYS.map((key) => {
                      const on = iconOf(c.id) === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          title={t(COURSE_ICON_LABELS[key])}
                          aria-label={t(COURSE_ICON_LABELS[key])}
                          aria-pressed={on}
                          onClick={() => setStyle(c.id, { icon: key })}
                          style={on ? { color, backgroundColor: `${color}26` } : { color }}
                          className={`grid h-9 w-9 place-items-center rounded-lg ${on ? 'ring-2 ring-current' : 'hover:bg-fill-strong'}`}
                        >
                          <CourseIconShape iconKey={key} className="h-5 w-5" />
                        </button>
                      );
                    })}
                  </div>
                  {(styles[c.id]?.color || styles[c.id]?.icon) && (
                    <button type="button" onClick={() => reset(c.id)} className={`text-xs ${linkClass}`}>
                      {t('Back to the automatic color and icon')}
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      </div>
    </Card>
  );
}
