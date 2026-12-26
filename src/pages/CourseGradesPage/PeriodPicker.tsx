import type { GradingPeriod } from '../../api/types';
import { Select } from '../../components/Select';
import { t } from '../../i18n';

/**
 * Grades area: which grading period the screen shows ("All grading periods" when the course allows that total). `bare`:
 * without its words, on a phone, beside the grade card's title or the way back (the dropdown has them as its name).
 */
export function PeriodPicker({ periods, value, allowAll, bare, onChange }: { periods: GradingPeriod[]; value: number | 'all'; allowAll: boolean; bare?: boolean; onChange: (p: number | 'all') => void }) {
  return (
    <label className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
      {!bare && <span className="font-medium">{t('Grading period')}</span>}
      <Select
        label={t('Grading period')}
        value={value}
        onChange={onChange}
        options={[...(allowAll ? [{ value: 'all' as const, label: t('All grading periods') }] : []), ...periods.map((p) => ({ value: Number(p.id), label: p.is_closed ? t('{title} (closed)', { title: p.title }) : p.title }))]}
      />
    </label>
  );
}
