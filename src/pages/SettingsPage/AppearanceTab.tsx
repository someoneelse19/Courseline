import { useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { buttonClass, Card, fieldClass } from '../../components/ui';
import { useTheme } from '../../context/ThemeContext';
import { useLeave } from '../../context/LeaveContext';
import { ACCENT_PRESETS, DEFAULT_ACCENT } from '../../lib/accent';
import { exportSettings, importSettings, parseSettingsFile, settingsFileName } from '../../lib/settingsTransfer';
import { setSidebarChoice, useSidebarChoices, type SidebarEntry } from '../../lib/sidebarEntries';
import { t, LANGUAGES, type Language } from '../../i18n';
import { useLanguage } from '../../context/LanguageContext';
import { UiIcon } from '../../components/icons';
import { loadA11y, saveA11y, type A11ySettings } from '../../lib/a11y';

// Settings → Appearance: language, theme, accent, sidebar, trusted sites, and exporting the settings.

export function LanguagePicker() {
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
export function TrustedSites() {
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
export function SettingsTransfer() {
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

export function ThemePicker() {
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

/**
 * Which sidebar items show (lib/sidebarEntries.ts). Dashboard, Messages and Settings always show, so they are listed
 * as on and cannot be changed. My files and Groups are listed only with a token.
 */
export function SidebarEntries() {
  const { source } = useAuth();
  const choices = useSidebarChoices();
  const token = source === 'token';
  const row = (entry: SidebarEntry | null, label: string, note?: string) => (
    <label key={label} className={`flex items-start gap-3 py-2 ${entry ? '' : 'opacity-60'}`}>
      <input
        type="checkbox"
        checked={entry ? choices[entry] : true}
        disabled={!entry}
        onChange={(e) => entry && setSidebarChoice(entry, e.target.checked)}
        className="mt-0.5 h-4 w-4 accent-accent-600"
      />
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {note && <span className="block text-xs text-muted">{note}</span>}
      </span>
    </label>
  );
  return (
    <Card title={t('Sidebar')}>
      <p className="-mt-1 mb-3 text-sm text-muted">
        {t('Choose which items show in the sidebar. A hidden item still opens if you go to its page.')}
      </p>
      {row(null, t('Dashboard'), t('Always shown.'))}
      {row('assignments', t('All assignments'))}
      {row('calendar', t('Calendar'))}
      {row(null, t('Messages'), t('Always shown.'))}
      {row('communities', t('Communities'))}
      {token && row('groups', t('Groups'), t('Shown once you are in a group. A course’s groups are always in its People tab.'))}
      {token && row('myFiles', t('My files'), t('Your own files in Canvas.'))}
    </Card>
  );
}

export function AccentPicker() {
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

/** Settings → Appearance → Accessibility: high contrast and the dyslexia-friendly font (lib/a11y.ts), at once. */
export function AccessibilitySettings() {
  const [settings, setSettings] = useState(loadA11y);
  const change = (patch: Partial<A11ySettings>) => {
    const next = { ...settings, ...patch };
    saveA11y(next);
    setSettings(next);
  };
  const option = (key: keyof A11ySettings, label: string, detail: string) => (
    <label className="flex cursor-pointer items-start gap-3 py-2">
      <input type="checkbox" checked={settings[key]} onChange={(e) => change({ [key]: e.target.checked })} className="mt-0.5 h-4 w-4 accent-accent-600" />
      <span className="text-sm">
        <span className="font-medium">{label}</span>
        <span className="block text-xs text-muted">{detail}</span>
      </span>
    </label>
  );
  return (
    <Card title={t('Accessibility')}>
      {option('contrast', t('High contrast'), t('Darker text, lines you can see and a thicker focus ring, in light and dark mode.'))}
      {option('dyslexicFont', t('Dyslexia-friendly font'), t('OpenDyslexic, with a little more space between letters, words and lines.'))}
    </Card>
  );
}
