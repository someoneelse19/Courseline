import { useState } from 'react';
import { buttonClass, Card } from '../../components/ui';
import { useTheme } from '../../context/ThemeContext';
import { ACCENT_PRESETS, DEFAULT_ACCENT } from '../../lib/accent';
import { t } from '../../i18n';
import { UiIcon } from '../../components/icons';
import { loadA11y, saveA11y, type A11ySettings } from '../../lib/a11y';

// Settings → Appearance: how Courseline looks (theme, accent color, accessibility).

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
      <div className="-my-2">
        {option('contrast', t('High contrast'), t('Darker text, lines you can see and a thicker focus ring, in light and dark mode.'))}
        {option('dyslexicFont', t('Dyslexia-friendly font'), t('OpenDyslexic, with a little more space between letters, words and lines.'))}
      </div>
    </Card>
  );
}
