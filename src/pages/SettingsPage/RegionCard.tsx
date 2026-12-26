// Settings → Account: the time zone and language of the student's Canvas account. They are Canvas's (its pages and
// emails, and the days due dates fall on there); Courseline's own language is in Settings → General.
import { useState, type ReactNode } from 'react';
import { useApi } from '../../context/AuthContext';
import { useRegion } from '../../hooks/useCanvasData';
import { canvasLocales, computerTimeZone, localeName, timeZones } from '../../lib/accountSettings';
import { Select } from '../../components/Select';
import { buttonClass, Card, ErrorMessage, Spinner } from '../../components/ui';
import { t } from '../../i18n';
import { changeProblem, OpenCanvasSettings } from './AccountShared';

export function RegionCard() {
  const api = useApi();
  const { data, error, refetch } = useRegion();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Shown while Canvas saves and reads back, so the choice does not jump.
  const [picked, setPicked] = useState<{ time_zone?: string; locale?: string }>({});

  const save = async (change: { time_zone?: string; locale?: string }) => {
    setPicked((p) => ({ ...p, ...change }));
    setBusy(true);
    setProblem(null);
    try {
      await api.setRegion(change);
      refetch();
    } catch (err) {
      setPicked({});
      setProblem(changeProblem(err));
    } finally {
      setBusy(false);
    }
  };

  const zone = picked.time_zone ?? data?.timeZone ?? '';
  const locale = picked.locale ?? data?.locale ?? '';
  const here = computerTimeZone();
  return (
    <Card title={t('Canvas time zone and language')} action={<OpenCanvasSettings />}>
      <p className="-mt-1 mb-3 text-sm text-muted">{t('For Canvas’s own pages and emails. Courseline’s language is in General.')}</p>
      {error ? (
        <ErrorMessage error={error} onRetry={refetch} />
      ) : !data ? (
        <Spinner />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t('Time zone')}>
            <Select
              label={t('Time zone')}
              className="w-full"
              value={zone}
              disabled={busy}
              onChange={(time_zone) => void save({ time_zone })}
              options={[...(zone ? [] : [{ value: '', label: t('Not set') }]), ...timeZones(zone || null).map((z) => ({ value: z, label: z.replace(/_/g, ' ') }))]}
            />
            {here && here !== zone && (
              <button type="button" disabled={busy} onClick={() => void save({ time_zone: here })} className={`mt-2 max-md:shrink max-md:whitespace-normal max-md:text-left ${buttonClass('ghost', 'sm')}`}>
                {t('Use this computer’s ({zone})', { zone: here.replace(/_/g, ' ') })}
              </button>
            )}
          </Field>
          <Field label={t('Language')}>
            <Select
              label={t('Language')}
              className="w-full"
              value={locale}
              disabled={busy}
              onChange={(to) => void save({ locale: to })}
              options={[
                { value: '', label: data.effectiveLocale && !data.locale ? t('The school’s ({language})', { language: localeName(data.effectiveLocale) }) : t('The school’s') },
                ...canvasLocales(locale || null).map((l) => ({ value: l.code, label: l.name })),
              ]}
            />
          </Field>
        </div>
      )}
      {problem && (
        <p role="alert" className="mt-2 text-xs text-red-700 dark:text-red-300">
          {problem}
        </p>
      )}
    </Card>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-xs font-medium text-muted">{label}</span>
      {children}
    </label>
  );
}
