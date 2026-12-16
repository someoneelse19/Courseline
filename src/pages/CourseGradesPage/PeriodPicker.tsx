import type { GradingPeriod } from '../../api/types';
import { fieldClass } from '../../components/ui';
import { t } from '../../i18n';

/** Grades area: which grading period the screen shows ("All grading periods" when the course allows that total). */
export function PeriodPicker({ periods, value, allowAll, onChange }: { periods: GradingPeriod[]; value: number | 'all'; allowAll: boolean; onChange: (p: number | 'all') => void }) {
  return (
    <label className="flex flex-wrap items-center gap-2 text-sm">
      <span className="font-medium">{t('Grading period')}</span>
      <select
        value={String(value)}
        onChange={(e) => onChange(e.target.value === 'all' ? 'all' : Number(e.target.value))}
        className={`px-2 py-1 ${fieldClass}`}
      >
        {allowAll && <option value="all">{t('All grading periods')}</option>}
        {periods.map((p) => (
          <option key={p.id} value={p.id}>
            {p.is_closed ? t('{title} (closed)', { title: p.title }) : p.title}
          </option>
        ))}
      </select>
    </label>
  );
}
