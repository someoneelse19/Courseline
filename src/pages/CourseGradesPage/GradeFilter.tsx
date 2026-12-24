import { Select } from '../../components/Select';
import { pillClass } from '../../components/ui';
import { usePhone } from '../../hooks/usePhone';
import { t } from '../../i18n';

export type Filter = 'all' | 'graded' | 'missing' | 'pending';
export interface FilterOption {
  key: Filter;
  label: string;
  n: number;
  /** Something in it has feedback not looked at yet. */
  unread: boolean;
}
interface Props {
  options: FilterOption[];
  value: Filter;
  onPick: (f: Filter) => void;
}

/** Which assignments the Grades table shows: pills, or on a phone, where they do not fit, a dropdown. */
export function GradeFilter(props: Props) {
  return usePhone() ? <FilterSelect {...props} /> : <FilterPills {...props} />;
}

function FilterPills({ options, value, onPick }: Props) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label={t('Filter assignments')}>
      {options.map((f) => (
        <button key={f.key} type="button" aria-pressed={value === f.key} onClick={() => onPick(f.key)} className={pillClass(value === f.key)}>
          {f.label} · {f.n}
          {f.unread && (
            <span className={`ml-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle ${value === f.key ? 'bg-white' : 'bg-accent-600 dark:bg-accent-400'}`} title={t('New feedback')}>
              <span className="sr-only">{t('New feedback')}</span>
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

function FilterSelect({ options, value, onPick }: Props) {
  return (
    <Select
      label={t('Filter assignments')}
      size="sm"
      value={value}
      onChange={onPick}
      options={options.map((f) => ({ value: f.key, label: f.label, n: f.n, mark: f.unread && <UnreadDot /> }))}
      mark={options.some((f) => f.unread) && <UnreadDot />}
    />
  );
}

export function UnreadDot() {
  return (
    <span className="h-2 w-2 shrink-0 rounded-full bg-accent-600 dark:bg-accent-400">
      <span className="sr-only">{t('New feedback')}</span>
    </span>
  );
}
