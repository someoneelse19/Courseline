import { useEffect, useId, useState, type ReactNode } from 'react';
import type { QuizQuestion } from '../../api/types';
import { HtmlContent } from '../../components/HtmlContent';
import { UiIcon } from '../../components/icons';
import { RichTextOverlay } from '../../components/RichTextOverlay';
import { Select } from '../../components/Select';
import { buttonClass, ErrorMessage, fieldClass } from '../../components/ui';
import { useApi } from '../../context/AuthContext';
import { t } from '../../i18n';
import { blanksOf, kindOf, numberBlanks, optionsFor, parseNumber, type Answer } from '../../lib/quizTaking';

// One question's answer, drawn by its kind (lib/quizTaking.ts kindOf). `onChange(value, typing)`: typing = the student
// is still typing, so the answer is sent once they pause; otherwise it is sent at once.

type Props = {
  q: QuizQuestion;
  value: Answer;
  onChange: (value: Answer, typing: boolean) => void;
  courseId: number;
  quizId: number;
  /** The time left and whether the answer is saved, shown again in the essay's editor (it covers them). */
  note?: ReactNode;
  /** The attempt is being handed in: the essay's editor closes. */
  handingIn?: boolean;
  /** A file starts or stops being uploaded for the question. */
  onUploading?: (on: boolean) => void;
};

const str = (v: unknown) => (v == null ? '' : String(v));
const record = (v: Answer): Record<string, string> => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const list = (v: Answer): string[] => (Array.isArray(v) ? v : []);

/** The question's text, its blanks numbered when the fields under it are. */
export function QuestionText({ q }: { q: QuizQuestion }) {
  const kind = kindOf(q);
  const html = q.question_text ?? '';
  return <HtmlContent html={kind === 'blanks' || kind === 'dropdowns' ? numberBlanks(html, blanksOf(q)) : html} />;
}

function AnswerLabel({ a }: { a: NonNullable<QuizQuestion['answers']>[number] }) {
  return a.html ? <HtmlContent html={a.html} /> : <span>{a.text ?? ''}</span>;
}

export function QuestionInput({ q, value, onChange, courseId, quizId, note, handingIn = false, onUploading }: Props) {
  const name = useId();
  const answers = q.answers ?? [];
  switch (kindOf(q)) {
    case 'choice':
      return (
        <fieldset className="space-y-1.5">
          <legend className="sr-only">{t('Your answer')}</legend>
          {answers.map((a) => (
            <label key={a.id} className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5 hover:bg-fill">
              <input type="radio" name={name} checked={value === str(a.id)} onChange={() => onChange(str(a.id), false)} className="mt-0.5" />
              <span className="min-w-0 flex-1 text-sm">
                <AnswerLabel a={a} />
              </span>
            </label>
          ))}
        </fieldset>
      );
    case 'choices': {
      const picked = list(value);
      const toggle = (id: string, on: boolean) => onChange(on ? [...picked, id] : picked.filter((x) => x !== id), false);
      return (
        <fieldset className="space-y-1.5">
          <legend className="mb-1 text-xs text-muted">{t('Choose every answer that applies.')}</legend>
          {answers.map((a) => (
            <label key={a.id} className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5 hover:bg-fill">
              <input type="checkbox" checked={picked.includes(str(a.id))} onChange={(e) => toggle(str(a.id), e.target.checked)} className="mt-0.5" />
              <span className="min-w-0 flex-1 text-sm">
                <AnswerLabel a={a} />
              </span>
            </label>
          ))}
        </fieldset>
      );
    }
    case 'text':
      return (
        <input
          type="text"
          value={str(value)}
          onChange={(e) => onChange(e.target.value, true)}
          aria-label={t('Your answer')}
          className={`w-full max-w-md px-3 py-1.5 ${fieldClass}`}
        />
      );
    case 'number': {
      const text = str(value);
      const bad = text.trim() !== '' && parseNumber(text) == null;
      return (
        <div>
          <input
            type="text"
            inputMode="decimal"
            value={text}
            onChange={(e) => onChange(e.target.value, true)}
            aria-label={t('Your answer')}
            aria-invalid={bad}
            className={`w-48 px-3 py-1.5 ${fieldClass}`}
          />
          {bad && <p className="mt-1 text-xs text-red-700 dark:text-red-300">{t('Not a number yet, so it is not saved.')}</p>}
        </div>
      );
    }
    case 'essay':
      return <Essay value={str(value)} onChange={(html) => onChange(html, true)} note={note} handingIn={handingIn} />;
    case 'blanks': {
      const filled = record(value);
      return (
        <div className="space-y-2">
          {blanksOf(q).map((blank, i) => (
            <label key={blank} className="flex items-center gap-2 text-sm">
              <span className="w-8 shrink-0 text-muted">[{i + 1}]</span>
              <input
                type="text"
                value={filled[blank] ?? ''}
                onChange={(e) => onChange({ ...filled, [blank]: e.target.value }, true)}
                aria-label={t('Blank {n}', { n: i + 1 })}
                className={`w-full max-w-xs px-3 py-1.5 ${fieldClass}`}
              />
            </label>
          ))}
        </div>
      );
    }
    case 'dropdowns': {
      const chosen = record(value);
      return (
        <div className="space-y-2">
          {blanksOf(q).map((blank, i) => (
            <label key={blank} className="flex items-center gap-2 text-sm">
              <span className="w-8 shrink-0 text-muted">[{i + 1}]</span>
              <Select
                label={t('Blank {n}', { n: i + 1 })}
                value={chosen[blank] ?? ''}
                onChange={(id) => onChange({ ...chosen, [blank]: id }, false)}
                options={[{ value: '', label: t('Choose…') }, ...optionsFor(q, blank).map((a) => ({ value: str(a.id), label: a.text ?? '' }))]}
              />
            </label>
          ))}
        </div>
      );
    }
    case 'matching': {
      const pairs = record(value);
      // The right-hand choices: Canvas's list of matches, else each answer's own right side.
      const matches = q.matches?.length ? q.matches : answers.filter((a) => a.match_id != null).map((a) => ({ match_id: a.match_id!, text: a.right ?? '' }));
      return (
        <div className="space-y-2">
          {answers.map((a) => (
            <label key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <span className="min-w-0 flex-1 basis-40">{a.left ?? a.text ?? ''}</span>
              <Select
                label={t('Match for {item}', { item: a.left ?? a.text ?? '' })}
                value={pairs[str(a.id)] ?? ''}
                onChange={(id) => onChange({ ...pairs, [str(a.id)]: id }, false)}
                options={[{ value: '', label: t('Choose…') }, ...matches.map((m) => ({ value: str(m.match_id), label: m.text }))]}
              />
            </label>
          ))}
        </div>
      );
    }
    case 'files':
      return <Files onUploading={onUploading} ids={list(value)} onChange={(ids) => onChange(ids, false)} courseId={courseId} quizId={quizId} />;
    case 'none':
      return null;
    default:
      return <p className="text-sm text-muted">{t('Courseline cannot answer this kind of question. Answer it in Canvas.')}</p>;
  }
}

/**
 * An essay: what is written so far, and the editor in the overlay to write it. What is typed there is the answer at once,
 * as in the plain fields, so nothing is lost however the editor closes or the attempt is handed in.
 */
function Essay({ value, onChange, note, handingIn }: { value: string; onChange: (html: string) => void; note: ReactNode; handingIn: boolean }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (handingIn) setOpen(false);
  }, [handingIn]);
  const written = value.replace(/<[^>]*>/g, '').trim() !== '' || /<img\b/i.test(value);
  return (
    <div>
      {written && (
        <div className="mb-2 rounded-lg border border-edge px-3 py-2">
          <HtmlContent html={value} />
        </div>
      )}
      <button type="button" onClick={() => setOpen(true)} className={buttonClass('secondary', 'sm')}>
        <UiIcon name="pencil" className="h-4 w-4" />
        {written ? t('Edit your answer') : t('Write your answer')}
      </button>
      {open && (
        <RichTextOverlay
          title={t('Your answer')}
          initial={value}
          ariaLabel={t('Your answer')}
          saveLabel={t('Back to the quiz')}
          note={note}
          onTyped={onChange}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

/** A file-upload question: the files uploaded for it (their ids are the answer), and a picker for another. */
function Files({ ids, onChange, onUploading, courseId, quizId }: { ids: string[]; onChange: (ids: string[]) => void; onUploading?: (on: boolean) => void; courseId: number; quizId: number }) {
  const api = useApi();
  const [names, setNames] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    onUploading?.(true);
    setError(null);
    try {
      const up = await api.uploadQuizFile(courseId, quizId, file);
      setNames((n) => ({ ...n, [String(up.id)]: up.display_name ?? file.name }));
      onChange([...ids, String(up.id)]);
    } catch (err) {
      setError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setBusy(false);
      onUploading?.(false);
    }
  };
  return (
    <div className="space-y-2">
      {ids.length > 0 && (
        <ul className="space-y-1">
          {ids.map((id, i) => (
            <li key={id} className="flex items-center gap-2 text-sm">
              <UiIcon name="file" className="h-4 w-4 text-muted" />
              <span className="min-w-0 flex-1 truncate">{names[id] ?? t('File {n}', { n: i + 1 })}</span>
              <button type="button" onClick={() => onChange(ids.filter((x) => x !== id))} className={buttonClass('ghost', 'xs')}>
                {t('Remove')}
              </button>
            </li>
          ))}
        </ul>
      )}
      <label className={`${buttonClass('secondary', 'sm')} cursor-pointer ${busy ? 'pointer-events-none opacity-60' : ''}`}>
        <UiIcon name="upload" className="h-4 w-4" />
        {busy ? t('Uploading…') : t('Upload a file')}
        <input type="file" className="sr-only" disabled={busy} onChange={(e) => void pick(e.target.files?.[0])} />
      </label>
      {error && <ErrorMessage action error={error} />}
    </div>
  );
}
