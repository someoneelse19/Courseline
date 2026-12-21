/** One choice out of a few, side by side in a gray track (the calendar's Day, Week, Month, Year). */
export function Segmented<T extends string>({ label, options, value, onChange }: { label: string; options: readonly { value: T; label: string }[]; value: T; onChange: (value: T) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg bg-fill p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-md px-3 py-1 text-sm ${value === o.value ? 'bg-surface font-medium shadow-sm dark:bg-fill-strong' : 'text-muted hover:text-label'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
