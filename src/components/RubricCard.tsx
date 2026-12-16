import { useMemo, useState } from 'react';
import type { Assignment, RubricScores, Submission } from '../api/types';
import { useApi, useAuth } from '../context/AuthContext';
import { useQueryStore } from '../context/DataContext';
import { useRubricAssessments, useRubricSelfAssessment } from '../hooks/useCanvasData';
import { rubricViews, type RubricViewOption } from '../lib/rubric';
import { RubricForm, RubricView } from './Rubric';
import { buttonClass, Card, fieldClass } from './ui';
import { t } from '../i18n';

// The assignment page's Rubric card. It shows the criteria with one filled-in rubric marked: the teacher's (REST's
// rubric_assessment, once posted), the student's self-assessment or a classmate's review (GraphQL, getRubricAssessments),
// with a picker when there are several. While Canvas takes a self-assessment (enabled by the teacher, and only once),
// "Assess yourself" turns the card into a RubricForm. Extension mode (readOnly) shows the teacher's alone.

export function RubricCard({ courseId, assignment: a, sub, readOnly }: { courseId: number; assignment: Assignment; sub: Submission | undefined; readOnly: boolean }) {
  const api = useApi();
  const store = useQueryStore();
  const { user } = useAuth();
  const criteria = a.rubric ?? [];
  const self = useRubricSelfAssessment(a.id, !readOnly);
  const records = useRubricAssessments(readOnly ? null : (sub?.id ?? null));
  const views = useMemo(() => rubricViews(sub?.rubric_assessment, records.data ?? []), [sub?.rubric_assessment, records.data]);
  const [picked, setPicked] = useState<string | null>(null);
  const [assessing, setAssessing] = useState(false);
  const shown = views.find((v) => v.key === picked) ?? views[0];
  const hidePoints = !!a.rubric_settings?.hide_points;
  const associationId = self.data?.associationId ?? null;
  const canSelfAssess = !readOnly && !!user && !!self.data?.enabled && !!self.data.canUpdate && associationId != null;

  const label = (v: RubricViewOption) => (v.kind === 'grading' ? t('Teacher') : v.kind === 'self' ? t('You') : t('Classmate {n}', { n: v.n ?? 1 }));
  const caption = (v: RubricViewOption) =>
    v.kind === 'grading' ? t("Your teacher's assessment") : v.kind === 'self' ? t('Your self-assessment') : t('A classmate’s review ({n})', { n: v.n ?? 1 });

  const selfAssess = async (scores: RubricScores) => {
    await api.assessWithRubric(courseId, associationId!, { userId: user!.id }, 'self_assessment', scores);
    setAssessing(false);
    setPicked('self');
    store.refreshMatching((key) => key === `rubricSelf:${a.id}` || (sub?.id != null && key === `rubricAssessments:${sub.id}`));
  };

  const picker =
    views.length > 1 && !assessing ? (
      <select value={shown!.key} onChange={(e) => setPicked(e.target.value)} aria-label={t('Whose assessment')} className={`max-w-[12rem] px-2 py-1 text-xs ${fieldClass}`}>
        {views.map((v) => (
          <option key={v.key} value={v.key}>
            {label(v)}
          </option>
        ))}
      </select>
    ) : undefined;

  return (
    <Card title={t('Rubric')} action={picker}>
      {assessing ? (
        <>
          <p className="mb-4 text-sm text-muted">{t('Canvas takes one self-assessment, so check it before you submit.')}</p>
          <RubricForm
            criteria={criteria}
            hidePoints={hidePoints}
            freeForm={!!a.rubric_settings?.free_form_criterion_comments}
            submitLabel={t('Submit self-assessment')}
            onSubmit={selfAssess}
            onCancel={() => setAssessing(false)}
          />
        </>
      ) : (
        <>
          {shown && (views.length > 1 || shown.kind !== 'grading') && <p className="mb-3 text-xs font-medium text-muted">{caption(shown)}</p>}
          <RubricView criteria={criteria} scores={shown?.scores} hidePoints={hidePoints} />
          {canSelfAssess && (
            <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-separator pt-4">
              <button type="button" onClick={() => setAssessing(true)} className={buttonClass('secondary')}>
                {t('Assess yourself')}
              </button>
              <p className="min-w-0 flex-1 text-xs text-muted">{t('Your teacher asks you to fill in the rubric for your own work.')}</p>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
