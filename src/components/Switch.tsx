/**
 * An on/off switch, as on the iPhone, for something that is on or off by itself and changes at once (a setting), and in
 * the rows of a phone's sheet. What is part of a form, or one of several things picked from a list, is a checkbox.
 * Inside a <label> that names it, or with a `label`.
 */
export function Switch({ checked, onChange, disabled, label }: { checked: boolean; onChange: (on: boolean) => void; disabled?: boolean; label?: string }) {
  return (
    <span className={`relative inline-flex h-7 w-12 shrink-0 md:h-5 md:w-9 ${disabled ? 'opacity-50' : ''}`}>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        aria-label={label}
        onChange={(e) => onChange(e.target.checked)}
        className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"
      />
      <span aria-hidden className="h-full w-full rounded-full bg-fill-strong transition-colors peer-checked:bg-accent-600 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent-500 motion-reduce:transition-none" />
      <span aria-hidden className="absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5 motion-reduce:transition-none md:h-4 md:w-4 md:peer-checked:translate-x-4" />
    </span>
  );
}
