import type { GradingPeriod } from '../../api/types';
import { Select } from '../../components/Select';
import { t } from '../../i18n';

/** Grades area: which grading period the screen shows ("All grading periods" when the course allows that total). */
export function PeriodPicker({ periods, value, allowAll, onChange }: { periods: GradingPeriod[]; value: number | 'all'; allowAll: boolean; onChange: (p: number | 'all') => void }) {
  return (
    <label className="flex flex-wrap items-center gap-2 text-sm">
      <span className="font-medium">{t('Grading period')}</span>
      <Select
        label={t('Grading period')}
        value={value}
        onChange={onChange}
        options={[...(allowAll ? [{ value: 'all' as const, label: t('All grading periods') }] : []), ...periods.map((p) => ({ value: Number(p.id), label: p.is_closed ? t('{title} (closed)', { title: p.title }) : p.title }))]}
      />
    </label>
  );
}
