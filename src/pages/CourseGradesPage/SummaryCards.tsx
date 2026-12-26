import { GradeTrendChart, type TrendDatum } from '../../components/GradeTrendChart';
import { Card, EmptyState } from '../../components/ui';
import { t, tc } from '../../i18n';

/** How the grade has moved, or why there is nothing to draw. */
export function TrendCard({ data, totalHidden, lettersOnly }: { data: TrendDatum[]; totalHidden: boolean; lettersOnly: boolean }) {
  return (
    <Card title={t('Grade over time')} className="flex flex-col lg:col-span-2">
      <p className="-mt-2 mb-2 text-xs text-muted">{t('Your current grade over time: it changes on the day each assignment is graded.')}</p>
      {totalHidden ? (
        <EmptyState>{t('Your teacher hides the course total, so there is no grade over time to show.')}</EmptyState>
      ) : lettersOnly ? (
        <EmptyState>{t('This course shows letter grades only, so there is no grade over time to show.')}</EmptyState>
      ) : data.length < 2 ? (
        <EmptyState>{t('Not enough graded work yet to show a trend.')}</EmptyState>
      ) : (
        <GradeTrendChart data={data} />
      )}
    </Card>
  );
}

/** How many assignments are graded, missing and not graded. */
export function WorkStatusCard({ counts }: { counts: { graded: number; missing: number; pending: number } }) {
  return (
    <Card title={t('Work status')}>
      <dl className="grid grid-cols-3 gap-2 text-center">
        {[
          [tc('Graded', 'many'), counts.graded],
          [tc('Missing', 'many'), counts.missing],
          [t('Not graded'), counts.pending],
        ].map(([k, v]) => (
          <div key={k}>
            <dd className="text-2xl font-semibold">{v}</dd>
            <dt className="text-xs text-muted">{k}</dt>
          </div>
        ))}
      </dl>
    </Card>
  );
}
