import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useLeave } from '../../context/LeaveContext';
import { buttonClass, Card, fieldClass, rowsClass } from '../../components/ui';
import { getLocale, t, LANGUAGES, type Language } from '../../i18n';
import { keepsData, setKeepsData } from '../../lib/savedData';
import { setSidebarChoice, useSidebarChoices, type SidebarEntry } from '../../lib/sidebarEntries';
import { clockIsGuessed, loadClockChoice, saveClockChoice, withClock, type ClockChoice } from '../../lib/systemClock';
import { openWelcome } from '../../lib/welcome';

// Settings → General: how Courseline behaves (language, date and time, sidebar, leaving for other sites) and the tour.
// Exporting and importing the settings is in SettingsTransfer.tsx.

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

/** The 12/24-hour clock and the calendar's first weekday: as the computer has them, or as picked here (lib/systemClock.ts). */
export function ClockSettings() {
  const [choice, setChoice] = useState<ClockChoice>(loadClockChoice);
  const change = (patch: Partial<ClockChoice>) => {
    const next = { ...choice, ...patch };
    saveClockChoice(next);
    setChoice(next);
  };
  const weekday = (day: number) => new Date(2023, 0, 1 + day).toLocaleDateString(getLocale(), { weekday: 'long' }); // Jan 1, 2023 was a Sunday
  const field = `mt-1 block px-3 py-1.5 ${fieldClass}`;
  return (
    <Card title={t('Date and time')}>
      <div className="flex flex-wrap gap-x-6 gap-y-3">
        <label className="text-sm font-medium">
          {t('Clock')}
          <select value={choice.hourCycle ?? ''} onChange={(e) => change({ hourCycle: (e.target.value || undefined) as ClockChoice['hourCycle'] })} className={field}>
            <option value="">{t('Automatic')}</option>
            <option value="h12">{t('12-hour (3:06 PM)')}</option>
            <option value="h23">{t('24-hour (15:06)')}</option>
          </select>
        </label>
        <label className="text-sm font-medium">
          {t('Weeks start on')}
          <select value={choice.firstDay ?? ''} onChange={(e) => change({ firstDay: e.target.value === '' ? undefined : Number(e.target.value) })} className={field}>
            <option value="">{t('Automatic')}</option>
            {[1, 6, 0].map((day) => (
              <option key={day} value={day}>
                {weekday(day)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="mt-3 text-sm text-muted">
        {t('Times look like this: {time}', { time: new Date().toLocaleTimeString(getLocale(), withClock({ hour: 'numeric', minute: '2-digit' })) })}
      </p>
      {clockIsGuessed() && (
        <p className="mt-1 text-sm text-muted">{t('This browser does not tell Courseline which clock your device uses, so this goes by your time zone and region. If it is wrong, pick one above.')}</p>
      )}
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
      <div className="-my-2">
        {row(null, t('Dashboard'), t('Always shown.'))}
        {row('assignments', t('All assignments'))}
        {row('calendar', t('Calendar'))}
        {row(null, t('Messages'), t('Always shown.'))}
        {row('communities', t('Communities'))}
        {token && row('groups', t('Groups'), t('Shown once you are in a group. A course’s groups are always in its People tab.'))}
        {token && row('myFiles', t('My files'), t('Your own files in Canvas.'))}
      </div>
    </Card>
  );
}

/** Whether a copy of what Canvas sent stays in this browser between visits (lib/savedData.ts). Token mode only. */
export function KeepData() {
  const { source } = useAuth();
  const [on, setOn] = useState(keepsData);
  if (source !== 'token') return null;
  return (
    <Card title={t('Faster start')}>
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => {
            setKeepsData(e.target.checked);
            setOn(e.target.checked);
          }}
          className="mt-0.5 h-4 w-4 accent-accent-600"
        />
        <span>
          <span className="block text-sm font-medium">{t('Keep a copy of your courses in this browser')}</span>
          <span className="block text-sm text-muted">
            {t('Screens open with what they showed last time while the latest loads. The copy is encrypted, never holds your messages, and is deleted after a week or when you log out.')}
          </span>
        </span>
      </label>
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
        <ul className={rowsClass(2)}>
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

/** The first-run tour and setup (components/Welcome/), again. */
export function GettingStarted() {
  const { source } = useAuth();
  if (source !== 'token') return null; // as at the first run
  return (
    <Card title={t('Getting started')}>
      <p className="-mt-1 mb-3 text-sm text-muted">{t('See the tour again, or go through the first setup: your courses, their icons and colors, and how Courseline looks.')}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => openWelcome('tour')} className={buttonClass()}>
          {t('Show me around')}
        </button>
        <button type="button" onClick={() => openWelcome('courses')} className={buttonClass()}>
          {t('Go through the setup')}
        </button>
      </div>
    </Card>
  );
}
