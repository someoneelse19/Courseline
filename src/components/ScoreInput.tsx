import { useState } from 'react';
import { formatNumber } from '../lib/format';
import { parseNumber } from '../lib/quizTaking';

/**
 * A score typed in (a What-if score, a rubric's points): "8.5" or "8,5", in any language. Not `type="number"`, which takes only the decimal mark of the
 * browser's own language and gives nothing for the other. What was typed stays as it is while it is still the score.
 * `label` is its name when no `<label>` is around it.
 */
export function ScoreInput({ label, value, onChange, placeholder, disabled, className }: { label?: string; value: number | null; onChange: (score: number | null) => void; placeholder?: string; disabled?: boolean; className: string }) {
  const [typed, setTyped] = useState('');
  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      aria-label={label}
      placeholder={placeholder}
      value={parseNumber(typed) === value ? typed : value === null ? '' : formatNumber(value)}
      disabled={disabled}
      onChange={(e) => {
        const text = e.target.value.trim();
        if (!/^\d*[.,]?\d*$/.test(text)) return;
        setTyped(text);
        onChange(parseNumber(text));
      }}
      className={className}
    />
  );
}
