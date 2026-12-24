import { useRef, useState } from 'react';
import { actionsClass, buttonClass, Card } from '../../components/ui';
import { exportSettings, importSettings, parseSettingsFile, settingsFileName } from '../../lib/settingsTransfer';
import { t } from '../../i18n';

// Settings → General → Export and import settings: saves the settings to a file and loads them back
// (lib/settingsTransfer.ts), to move them to another browser. The import half is also in the first-run setup.

function download() {
  const blob = new Blob([JSON.stringify(exportSettings(), null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = settingsFileName();
  link.click();
  URL.revokeObjectURL(link.href);
}

/**
 * The **Import settings…** button. Loading replaces every setting, so it asks first, then reloads the page so every part
 * of the app reads the new values. `beforeReload` runs once they are saved.
 */
export function SettingsImport({ primary, beforeReload }: { primary?: boolean; beforeReload?: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ name: string; settings: Record<string, string> } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    const settings = parseSettingsFile(await file.text());
    setError(settings ? null : t('{name} is not a Courseline settings file.', { name: file.name }));
    setPending(settings ? { name: file.name, settings } : null);
  };

  if (pending) {
    return (
      <div role="alert" className="w-full rounded-lg bg-surface-2 p-3">
        <p className="text-sm">{t('Replace your settings with the ones in {name}? The page will reload.', { name: pending.name })}</p>
        <div className={`mt-3 ${actionsClass}`}>
          <button type="button" onClick={() => setPending(null)} className={buttonClass()}>
            {t('Cancel')}
          </button>
          <button
            type="button"
            onClick={() => {
              importSettings(pending.settings);
              beforeReload?.();
              window.location.reload();
            }}
            className={buttonClass('primary')}
          >
            {t('Replace settings')}
          </button>
        </div>
      </div>
    );
  }
  return (
    <>
      <button type="button" onClick={() => input.current?.click()} className={buttonClass(primary ? 'primary' : 'secondary')}>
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
      {error && <p role="alert" className="w-full text-xs text-red-700 dark:text-red-300">{error}</p>}
    </>
  );
}

export function SettingsTransfer() {
  return (
    <Card title={t('Export and import settings')}>
      <p className="-mt-1 mb-3 text-sm text-muted">
        {t('Save your theme, accent color, language, chosen courses, course order, nicknames, colors and icons, and trusted sites to a file, then import it in another browser. Your sign-in is not included.')}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={download} className={buttonClass()}>
          {t('Export settings')}
        </button>
        <SettingsImport />
      </div>
    </Card>
  );
}
