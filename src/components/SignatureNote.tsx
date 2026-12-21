import { t } from '../i18n';

/** Under a message being written: the Canvas signature it will end with, and leaving it out of this one. Nothing without one. */
export function SignatureNote({ signature, on, onChange }: { signature: string | null; on: boolean; onChange: (on: boolean) => void }) {
  if (!signature) return null;
  return (
    <label className="mt-2 flex items-start gap-2 text-xs text-muted max-md:items-center">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="mt-0.5" />
      {/* One line on a phone, where the keyboard leaves little room. */}
      <span className="min-w-0 max-md:truncate">
        {t('Sign with:')} <span className={`whitespace-pre-line max-md:whitespace-nowrap ${on ? '' : 'line-through'}`}>{signature}</span>
      </span>
    </label>
  );
}
