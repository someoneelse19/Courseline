import { useMemo, useState } from 'react';
import { t } from '../i18n';
import { crashReport, REPORTS_URL, reportText, sendCrashReport } from '../lib/crashReport';

/** On the crash screen: shows what a report says, and sends it (or copies it, in a build with nowhere to send it). */
export function SendCrashReport({ error, url = REPORTS_URL }: { error: Error; url?: string }) {
  const report = useMemo(() => crashReport(error), [error]);
  const text = reportText(report);
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'failed'>('idle');

  const go = async () => {
    setState('sending');
    try {
      if (url) await sendCrashReport(report, url);
      else await navigator.clipboard.writeText(text);
      setState('done');
    } catch {
      setState('failed');
    }
  };

  return (
    <div className="mt-5 border-t border-red-200 pt-4 text-sm dark:border-red-900">
      <p>{url ? t('You can send a report of this crash, so it can be fixed. It does not say who you are.') : t('You can copy the details of this crash, to report it.')}</p>
      <details className="mt-2">
        <summary className="cursor-pointer font-medium">{t('What the report says')}</summary>
        <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-md bg-surface p-3 text-xs text-label">{text}</pre>
      </details>
      <div className="mt-3 flex flex-wrap items-center gap-3" aria-live="polite">
        {state !== 'done' && (
          <button
            type="button"
            onClick={() => void go()}
            disabled={state === 'sending'}
            className="rounded-md border border-red-300 px-3 py-1.5 font-medium hover:bg-red-100 disabled:opacity-60 dark:border-red-800 dark:hover:bg-red-900"
          >
            {state === 'sending' ? t('Sending…') : url ? t('Send report') : t('Copy details')}
          </button>
        )}
        {state === 'done' && <span>{url ? t('Report sent. Thank you.') : t('Copied.')}</span>}
        {state === 'failed' && <span>{url ? t('The report could not be sent. Try again later.') : t('The details could not be copied.')}</span>}
      </div>
    </div>
  );
}
