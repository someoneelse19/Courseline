/** Axis bounds and step the way Excel picks them: zero included unless the data sit high above it, 5% headroom. */
export function niceScale(lo: number, hi: number, maxTicks: number, fixed: { min?: number; max?: number; unit?: number } = {}, pad = true): { min: number; max: number; step: number } {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    lo = 0;
    hi = 1;
  }
  if (lo > hi) [lo, hi] = [hi, lo];
  if (lo >= 0 && (hi === 0 || (hi - lo) / hi > 1 / 6)) lo = 0;
  if (hi <= 0 && (lo === 0 || (lo - hi) / lo > 1 / 6)) hi = 0;
  if (fixed.min !== undefined) lo = fixed.min;
  if (fixed.max !== undefined) hi = fixed.max;
  if (hi === lo) hi = lo === 0 ? 1 : lo + Math.abs(lo) * 0.1;
  const range = hi - lo;
  const top = fixed.max === undefined && pad && hi > 0 ? hi + range * 0.05 : hi;
  const bottom = fixed.min === undefined && pad && lo < 0 ? lo - range * 0.05 : lo;
  let step = fixed.unit && fixed.unit > 0 ? fixed.unit : 0;
  if (!step) {
    const ticks = Math.max(2, maxTicks);
    const rough = (top - bottom) / ticks;
    const mag = 10 ** Math.floor(Math.log10(rough));
    step = [1, 2, 5, 10, 20].map((m) => m * mag).find((s) => Math.ceil(top / s - 1e-9) - Math.floor(bottom / s + 1e-9) <= ticks) ?? 10 * mag;
  }
  const clean = (n: number) => Number(n.toPrecision(12));
  return {
    min: fixed.min !== undefined ? fixed.min : clean(Math.floor(bottom / step + 1e-9) * step),
    max: fixed.max !== undefined ? fixed.max : clean(Math.ceil(top / step - 1e-9) * step),
    step,
  };
}

export function ticksOf(scale: { min: number; max: number; step: number }): number[] {
  const out: number[] = [];
  for (let v = scale.min, i = 0; v <= scale.max + scale.step * 1e-6 && i < 200; v = scale.min + ++i * scale.step) out.push(Number(v.toPrecision(12)));
  return out;
}
