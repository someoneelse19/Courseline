// Markdown pieces: headings, rubrics, scores and statuses, class statistics, quiz results.

import type { Assignment, RubricCriterion, ScoreStatistics, Submission } from '../../api/types';
import { outcomeLabel, tally, type QuizResult } from '../quizResults';

// ---------- Markdown pieces ----------

export const heading = (level: number, text: string) => `${'#'.repeat(Math.min(Math.max(level, 1), 6))} ${text}`;

export function rubricMarkdown(criteria: RubricCriterion[], level: number): string {
  const lines = [heading(level, 'Rubric'), ''];
  for (const c of criteria) {
    lines.push(`- **${c.description}** (${c.points} pts)${c.long_description ? `: ${c.long_description.replace(/\s+/g, ' ')}` : ''}`);
    for (const r of c.ratings) lines.push(`  - ${r.points} pts, ${r.description}${r.long_description ? `: ${r.long_description.replace(/\s+/g, ' ')}` : ''}`);
  }
  return lines.join('\n');
}

// ---------- grades ----------

/** 8.5, 10, 0.33: at most two decimals, no trailing zeros. */
export const num = (n: number) => String(Math.round(n * 100) / 100);
export const pct = (n: number | null | undefined) => (n == null ? '' : `${num(n)}%`);

/** "8 / 10 (80%)", "8", or "" when there is no score. */
export function scoreText(score: number | null | undefined, outOf: number | null | undefined): string {
  if (score == null) return '';
  if (outOf == null || outOf <= 0) return num(score);
  return `${num(score)} / ${num(outOf)} (${pct((score / outOf) * 100)})`;
}

/** Where the work stands, in plain words. */
export function statusText(a: Assignment, s: Submission | undefined, now: Date): string {
  if (!s) return 'no submission recorded';
  if (s.excused) return 'excused';
  const late = s.late ? ', late' : '';
  if (s.missing) return 'missing';
  if (s.score != null || s.workflow_state === 'graded') return s.score == null && !s.grade ? `submitted${late}, not graded yet` : `graded${late}`;
  if (s.workflow_state === 'pending_review') return `submitted${late}, waiting for review`;
  if (s.workflow_state === 'submitted' || s.submitted_at) return `submitted${late}, not graded yet`;
  return a.due_at && new Date(a.due_at) < now ? 'not submitted' : 'not submitted yet';
}

export function statsText(st: ScoreStatistics): string {
  return [`low ${num(st.min)}`, st.lower_q != null ? `25% ${num(st.lower_q)}` : '', `median ${num(st.median)}`, st.upper_q != null ? `75% ${num(st.upper_q)}` : '', `high ${num(st.max)}`, `mean ${num(st.mean)}`]
    .filter(Boolean)
    .join(', ');
}

export const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
export const cell = (s: string) => oneLine(s).replace(/\|/g, '\\|');

export function quizResultMarkdown(r: QuizResult, level: number): string {
  const lines = [heading(level, `Question by question${r.attempt ? ` (attempt ${r.attempt})` : ''}`), ''];
  const summary = tally(r);
  if (summary) lines.push(`**${summary}.**`, '');
  if (r.note) lines.push(`_${r.note}_`, '');
  for (const q of r.questions) {
    const pts = q.points != null || q.pointsPossible != null ? ` (${q.points != null ? num(q.points) : '?'}${q.pointsPossible != null ? ` / ${num(q.pointsPossible)}` : ''} pts)` : '';
    lines.push(`${q.number}. ${outcomeLabel[q.outcome]}${pts}${q.name ? `: **${oneLine(q.name)}**` : ''}`);
    if (q.text) lines.push('', ...q.text.split('\n').map((l) => (l ? `   ${l}` : '')), '');
    if (q.yourAnswer) lines.push(`   - Your answer: ${oneLine(q.yourAnswer)}`);
    if (q.correctAnswer) lines.push(`   - Right answer: ${oneLine(q.correctAnswer)}`);
    lines.push('');
  }
  return lines.join('\n').trimEnd();
}
