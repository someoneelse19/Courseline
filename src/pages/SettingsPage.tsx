import { useEffect, useId, useRef, useState } from 'react';
import { CanvasConnection } from '../components/CanvasConnection';
import { CapturedDataBrowser } from '../components/CapturedDataBrowser';
import { MicrosoftTest } from '../components/MicrosoftTest';
import { TokenForm } from '../components/TokenForm';
import { microsoftConfigured } from '../lib/microsoft';
import { useAuth } from '../context/AuthContext';
import { usePull } from '../context/PullContext';
import { API_ONLY } from '../edition';
import { useExtensionSetup } from '../extension/useExtensionSetup';
import { useSearchParams } from 'react-router-dom';
import { buttonClass, Card, MoveButtons, tabBarClass, tabClass, EmptyState, ErrorMessage, PageTitle, Spinner, fieldClass } from '../components/ui';
import { useCourseFilter } from '../context/CourseFilterContext';
import { useTheme } from '../context/ThemeContext';
import { useLeave } from '../context/LeaveContext';
import { ACCENT_PRESETS, DEFAULT_ACCENT } from '../lib/accent';
import { exportSettings, importSettings, parseSettingsFile, settingsFileName } from '../lib/settingsTransfer';
import { setSidebarChoice, useSidebarChoices } from '../lib/sidebarEntries';
import { CourseIconShape } from '../components/icons';
import { NICKNAME_MAX, useCourseStyles } from '../context/CourseStyleContext';
import { useCourseColors, useCourseIcons, useCourses, useVisibleCourses } from '../hooks/useCanvasData';
import { COURSE_ICON_KEYS, COURSE_ICON_LABELS } from '../lib/courseIcons';
import { COURSE_COLORS } from '../lib/courseColor';
import { t, LANGUAGES, type Language } from '../i18n';
import { useLanguage } from '../context/LanguageContext';
import { UiIcon } from '../components/icons';
import { LogoutButton } from '../components/LogoutButton';
import { TokenExpirySetting } from '../components/TokenExpiry';
import { AccountTab } from './SettingsAccount';

// Sections are grouped into tabs so the page stays short. The open tab lives in the URL
// (/settings?tab=courses) so it can be linked to and survives a reload. Add a section: put its
// card in the right tab below, or add a tab to TABS.
type Tab = 'connection' | 'appearance' | 'courses' | 'account';
const TABS: { id: Tab; label: string }[] = [
  { id: 'appearance', label: 'Appearance' },
  { id: 'courses', label: 'Courses' },
  { id: 'account', label: 'Canvas account' },
  { id: 'connection', label: 'Connection' },
];

export function SettingsPage() {
  const [params, setParams] = useSearchParams();
  // The first tab (Appearance) unless the address asks for another.
  const asked = params.get('tab');
  const tab: Tab = TABS.some((x) => x.id === asked) ? (asked as Tab) : TABS[0].id;

  return (
    <>
      <PageTitle>{t('Settings')}</PageTitle>
      <div role="tablist" className={`mb-6 ${tabBarClass}`}>
        {TABS.map((x) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            aria-selected={tab === x.id}
            onClick={() => setParams(x.id === TABS[0].id ? {} : { tab: x.id }, { replace: true })}
            className={tabClass(tab === x.id)}
          >
            {t(x.label)}
          </button>
        ))}
      </div>
      <div className="space-y-6">
        {tab === 'connection' ? (
          <ConnectionTab />
        ) : tab === 'account' ? (
          <AccountTab />
        ) : tab === 'appearance' ? (
          <>
            <LanguagePicker />
            <ThemePicker />
            <AccentPicker />
            <SidebarEntries />
            <TrustedSites />
            <SettingsTransfer />
          </>
        ) : (
          <>
            <CourseStylePicker />
            <CoursePicker />
          </>
        )}
      </div>
    </>
  );
}

// How Courseline gets your Canvas data, and everything to set it up: the extension, the Canvas address, a sync, and
// the alternative of an access token.
function PullAPage() {
  const { pullAddress, running } = usePull();
  const [address, setAddress] = useState('');
  const [error, setError] = useState<string | null>(null);

  return (
    <Card title={t('Pull a page')}>
      <p className="-mt-1 mb-3 text-sm text-muted">
        {t('Paste any page from your Canvas (or a path like /courses/12/announcements). It loads in a background tab and what it brings in is saved.')}
      </p>
      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(await pullAddress(address));
        }}
      >
        <input
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="https://yourschool.instructure.com/courses/12/announcements"
          aria-label={t('Canvas page address')}
          className={`min-w-0 flex-1 px-3 py-2 ${fieldClass}`}
        />
        <button
          disabled={running || !address.trim()}
          className={buttonClass()}
        >
          {t('Pull')}
        </button>
      </form>
      {error && <p role="alert" className="mt-2 text-xs text-red-700 dark:text-red-300">{error}</p>}
    </Card>
  );
}

function ConnectionTab() {
  const { source, baseUrl, enableExtension } = useAuth();
  const setup = useExtensionSetup();
  const { requestSync } = usePull();
  const [params, setParams] = useSearchParams();
  const usingExtension = source === 'extension';

  // The extension's "Sync in Courseline" button lands here with ?sync=1: show the plan to confirm.
  useEffect(() => {
    if (params.get('sync') !== '1') return;
    requestSync();
    const next = new URLSearchParams(params);
    next.delete('sync');
    setParams(next, { replace: true });
  }, [params, requestSync, setParams]);

  return (
    <>
      <Card title={t('How Courseline gets your data')}>
        <p className="text-sm">
          {usingExtension
            ? t('Right now: the Courseline browser extension. No access token is stored.')
            : t('Right now: an access token for {host}.', { host: baseUrl ?? '—' })}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {!usingExtension && setup.installed && (
            <button
              type="button"
              onClick={enableExtension}
              className={buttonClass()}
            >
              {t('Use the extension instead')}
            </button>
          )}
          <LogoutButton className={buttonClass()} />
        </div>
        {!usingExtension && <TokenExpirySetting />}
      </Card>

      {microsoftConfigured && <MicrosoftTest />}

      {/* The extension's own setup and tools: only while the data comes from it. With a token they do nothing; "Use
          the extension instead" above leads to its sign-in, which sets it up. */}
      {!API_ONLY && usingExtension && (
        <Card title={t('Browser extension')}>
          <CanvasConnection variant="settings" />
        </Card>
      )}

      {usingExtension && <PullAPage />}

      {usingExtension && setup.snapshot && (
        <Card title={t('Everything captured')}>
          <p className="-mt-1 mb-3 text-sm text-muted">
            {t('Every response Canvas’s own pages loaded, saved on this computer. Courseline shows some of it; the rest is kept so nothing is lost.')}
          </p>
          <CapturedDataBrowser snapshot={setup.snapshot} />
        </Card>
      )}

      {usingExtension && (
        <Card title={t('Use an access token instead')}>
          <p className="-mt-1 mb-3 text-sm text-muted">
            {t('A token gives full access, including opening files and submitting work, which the extension cannot do.')}
          </p>
          <TokenForm />
        </Card>
      )}
    </>
  );
}

function LanguagePicker() {
  const { language, setLanguage } = useLanguage();
  return (
    <Card title={t('Language')}>
      <p className="-mt-1 mb-3 text-sm text-muted">
        {t('Saved in this browser. Defaults to your browser’s language.')}
      </p>
      <select
        value={language}
        onChange={(e) => setLanguage(e.target.value as Language)}
        aria-label={t('Language')}
        className={`px-3 py-1.5 ${fieldClass}`}
      >
        {LANGUAGES.map((l) => (
          <option key={l.code} value={l.code}>
            {l.label}
          </option>
        ))}
      </select>
    </Card>
  );
}

/** The sites the student said not to ask about again before leaving Courseline (context/LeaveContext.tsx). */
function TrustedSites() {
  const { trusted, forget } = useLeave();
  return (
    <Card title={t('Leaving Courseline')}>
      <p className="-mt-1 mb-3 text-sm text-muted">
        {t('Before a link takes you to another site, Canvas included, Courseline asks first. These sites open without asking:')}
      </p>
      {trusted.length === 0 ? (
        <p className="text-sm text-faint">{t('None yet. Tick “Don’t ask again” when Courseline asks to add one.')}</p>
      ) : (
        <ul className="divide-y divide-separator">
          {trusted.map((host) => (
            <li key={host} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0 truncate">{host}</span>
              <button type="button" onClick={() => forget(host)} className={buttonClass('secondary', 'xs')}>
                {t('Ask again')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/**
 * Saves the settings to a file and loads them back (lib/settingsTransfer.ts), to move them to another browser. Loading
 * replaces them all, so it asks first, then reloads the page so every part of the app reads the new values.
 */
function SettingsTransfer() {
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ name: string; settings: Record<string, string> } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const download = () => {
    const blob = new Blob([JSON.stringify(exportSettings(), null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = settingsFileName();
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const pick = async (file: File | undefined) => {
    if (!file) return;
    const settings = parseSettingsFile(await file.text());
    setError(settings ? null : t('{name} is not a Courseline settings file.', { name: file.name }));
    setPending(settings ? { name: file.name, settings } : null);
  };

  return (
    <Card title={t('Export and import settings')}>
      <p className="-mt-1 mb-3 text-sm text-muted">
        {t('Save your theme, accent color, language, chosen courses, course order, nicknames, colors and icons, and trusted sites to a file, then import it in another browser. Your sign-in is not included.')}
      </p>
      {pending ? (
        <div role="alert" className="rounded-lg bg-surface-2 p-3">
          <p className="text-sm">{t('Replace your settings with the ones in {name}? The page will reload.', { name: pending.name })}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                importSettings(pending.settings);
                window.location.reload();
              }}
              className={buttonClass('primary')}
            >
              {t('Replace settings')}
            </button>
            <button type="button" onClick={() => setPending(null)} className={buttonClass()}>
              {t('Cancel')}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={download} className={buttonClass()}>
            {t('Export settings')}
          </button>
          <button type="button" onClick={() => input.current?.click()} className={buttonClass()}>
            {t('Import settings…')}
          </button>
          <input
            ref={input}
            type="file"
            accept="application/json,.json"
            aria-label={t('Settings file')}
            className="hidden"
            onChange={(e) => {
              void pick(e.target.files?.[0]);
              e.target.value = ''; // so picking the same file again still fires
            }}
          />
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-red-700 dark:text-red-300">{error}</p>}
    </Card>
  );
}

function ThemePicker() {
  const { theme, toggle } = useTheme();
  return (
    <Card title={t('Theme')}>
      <p className="-mt-1 mb-3 text-sm text-muted">
        {t('Saved in this browser. Defaults to your system setting.')}
      </p>
      <button
        type="button"
        onClick={toggle}
        className={buttonClass()}
      >
        <UiIcon name={theme === 'dark' ? 'sun' : 'moon'} />
        {theme === 'dark' ? t('Light mode') : t('Dark mode')}
      </button>
    </Card>
  );
}

/** Which of the token-only sidebar entries show (lib/sidebarEntries.ts). */
function SidebarEntries() {
  const { source } = useAuth();
  const choices = useSidebarChoices();
  if (source !== 'token') return null;
  const row = (entry: 'myFiles' | 'groups', label: string, note: string) => (
    <label className="flex items-start gap-3 py-2">
      <input type="checkbox" checked={choices[entry]} onChange={(e) => setSidebarChoice(entry, e.target.checked)} className="mt-0.5 h-4 w-4 accent-accent-600" />
      <span>
        <span className="block text-sm font-medium">{label}</span>
        <span className="block text-xs text-muted">{note}</span>
      </span>
    </label>
  );
  return (
    <Card title={t('Sidebar')}>
      {row('myFiles', t('My files'), t('Your own files in Canvas.'))}
      {row('groups', t('Groups'), t('Shown once you are in a group. A course’s groups are always in its People tab.'))}
    </Card>
  );
}

function AccentPicker() {
  const { accent, setAccent } = useTheme();
  const current = (accent ?? DEFAULT_ACCENT).toLowerCase();
  return (
    <Card title={t('Accent color')}>
      <p className="-mt-1 mb-3 text-sm text-muted">
        {t('Used for links, buttons and the active tab. Saved in this browser.')}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {ACCENT_PRESETS.map((p) => (
          <button
            key={p.hex}
            type="button"
            title={t(p.name)}
            aria-label={t(p.name)}
            aria-pressed={current === p.hex}
            onClick={() => setAccent(p.hex === DEFAULT_ACCENT ? null : p.hex)}
            style={{ backgroundColor: p.hex }}
            className={`h-8 w-8 rounded-full ring-offset-2 ring-offset-surface ${current === p.hex ? 'ring-2 ring-label' : 'hover:ring-2 hover:ring-faint'}`}
          />
        ))}
        <label className="ml-2 flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="color"
            aria-label={t('Custom accent color')}
            value={current}
            onChange={(e) => setAccent(e.target.value)}
            className="h-8 w-10 cursor-pointer rounded-sm border border-control bg-transparent p-0.5"
          />
          {t('Custom')}
        </label>
        {accent && (
          <button
            type="button"
            onClick={() => setAccent(null)}
            className={buttonClass()}
          >
            {t('Reset')}
          </button>
        )}
      </div>
    </Card>
  );
}

function CoursePicker() {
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
        {t('Only ticked courses appear on the dashboard, courses, assignments and grades pages. Saved in this browser.')}
      </p>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('Search courses…')}
            className={`min-w-0 flex-1 px-3 py-1.5 ${fieldClass}`}
          />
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
          <ul className="divide-y divide-separator">
            {shown.map((c) => (
              <li key={c.id}>
                <label className="flex cursor-pointer items-center gap-3 py-2.5">
                  <input type="checkbox" checked={checked(c.id)} onChange={() => toggle(c.id)} className="h-4 w-4 accent-accent-600" />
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
 * A course's nickname: shown everywhere in place of Canvas's name, kept in this browser. Saved when the field is left
 * or Enter is pressed (Escape puts back what was saved); blank goes back to Canvas's name.
 */
function NicknameField({ nickname, canvasName, onSave }: { nickname: string; canvasName: string; onSave: (value: string) => void }) {
  const id = useId();
  const [value, setValue] = useState(nickname);
  useEffect(() => setValue(nickname), [nickname]);
  const save = () => {
    if (value.trim() !== nickname) onSave(value);
  };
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
          maxLength={NICKNAME_MAX}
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
          <button type="button" onClick={() => onSave('')} className="shrink-0 text-xs text-accent-700 hover:underline dark:text-accent-300">
            {t('Use Canvas’s name')}
          </button>
        )}
      </div>
    </div>
  );
}

function CourseStylePicker() {
  const { data, error, refetch } = useVisibleCourses(); // only the courses chosen above, in the user's order
  const { styles, setStyle, reset, setNickname } = useCourseStyles();
  const { order, setOrder } = useCourseFilter();
  const colorOf = useCourseColors();
  const iconOf = useCourseIcons();
  const [open, setOpen] = useState<number | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  // Where the dragged course would land: just before or just after this course (drawn as a line).
  const [target, setTarget] = useState<{ id: number; after: boolean } | null>(null);

  if (error) return <ErrorMessage error={error} onRetry={refetch} />;
  if (!data) return <Spinner />;

  // Puts one course at position `to` among the ones listed here; courses not selected keep their saved places after them.
  const place = (id: number, to: number) => {
    const ids = data.map((c) => c.id).filter((x) => x !== id);
    ids.splice(Math.max(0, Math.min(to, ids.length)), 0, id);
    setOrder([...ids, ...(order ?? []).filter((x) => !ids.includes(x))]);
  };
  const endDrag = () => {
    setDragging(null);
    setTarget(null);
  };
  const drop = () => {
    if (dragging !== null && target && target.id !== dragging) {
      const rest = data.map((c) => c.id).filter((x) => x !== dragging);
      place(dragging, rest.indexOf(target.id) + (target.after ? 1 : 0));
    }
    endDrag();
  };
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
        {t('Drag a course, or use its arrows, to set the order your courses appear in everywhere. Click a course to give it a nickname or change its color and icon. Saved in this browser.')}
      </p>
      {data.length === 0 && <EmptyState>{t('No courses selected. Tick some under “Choose your courses”.')}</EmptyState>}
      <ol className="space-y-1">
        {data.map((c, i) => {
          const name = c.name ?? c.course_code ?? `Course ${c.id}`;
          const color = colorOf(c.id);
          const isOpen = open === c.id;
          // The school's names often end with the course code already; then it is not repeated underneath. Nor is
          // Canvas's placeholder term.
          const term = c.term?.name && c.term.name !== 'Default Term' ? c.term.name : null;
          // A nicknamed course shows Canvas's name underneath instead (the code is usually in it).
          const detail = c.original_name
            ? [c.original_name, term].filter(Boolean).join(' · ')
            : [c.course_code && !name.includes(c.course_code) ? c.course_code : null, term].filter(Boolean).join(' · ');
          return (
            <li
              key={c.id}
              draggable
              onDragStart={(e) => {
                setDragging(c.id);
                setOpen(null);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(e) => {
                if (dragging === null) return;
                e.preventDefault();
                const box = e.currentTarget.getBoundingClientRect();
                const after = e.clientY > box.top + box.height / 2;
                if (target?.id !== c.id || target.after !== after) setTarget({ id: c.id, after });
              }}
              onDrop={(e) => {
                e.preventDefault();
                drop();
              }}
              onDragEnd={endDrag}
              className={`relative rounded-lg ${isOpen ? 'bg-surface-2' : ''} ${dragging === c.id ? 'opacity-40' : ''}`}
            >
              {target?.id === c.id && dragging !== c.id && (
                <span aria-hidden className={`pointer-events-none absolute inset-x-2 z-10 h-0.5 rounded-full bg-accent-500 ${target.after ? '-bottom-0.5' : '-top-0.5'}`} />
              )}
              <div className="group flex items-center gap-2 rounded-lg py-1.5 pr-1.5 pl-1 hover:bg-fill">
                <span aria-hidden title={t('Drag to reorder')} className="cursor-grab p-1 text-faint group-hover:text-muted active:cursor-grabbing">
                  <UiIcon name="grip" />
                </span>
                <button
                  type="button"
                  onClick={() => setOpen(isOpen ? null : c.id)}
                  aria-expanded={isOpen}
                  aria-label={t('Change the name, color and icon of {name}', { name })}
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
                    className={`h-3.5 w-3.5 text-faint ${isOpen ? '' : 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100'}`}
                  />
                </button>
                <MoveButtons
                  name={name}
                  onUp={i === 0 ? undefined : () => place(c.id, i - 1)}
                  onDown={i === data.length - 1 ? undefined : () => place(c.id, i + 1)}
                />
              </div>
              {isOpen && (
                <div className="space-y-3 px-3 pt-1 pb-3 sm:pl-14">
                  <NicknameField
                    nickname={styles[c.id]?.nickname ?? ''}
                    canvasName={c.original_name ?? name}
                    onSave={(v) => setNickname(c.id, v)}
                  />
                  <div role="group" aria-label={t('Color for {name}', { name })} className="flex flex-wrap items-center gap-2">
                    {COURSE_COLORS.map((hex, n) => (
                      <button
                        key={hex}
                        type="button"
                        title={t('Color {n}', { n: n + 1 })}
                        aria-label={t('Color {n}', { n: n + 1 })}
                        aria-pressed={color === hex}
                        onClick={() => setStyle(c.id, { color: hex })}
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
                        onChange={(e) => setStyle(c.id, { color: e.target.value })}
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
                    <button type="button" onClick={() => reset(c.id)} className="text-xs text-accent-700 hover:underline dark:text-accent-300">
                      {t('Back to the automatic color and icon')}
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
