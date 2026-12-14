// Zoom: preset steps for the +/- buttons and keys; any value in between can be typed.
const ZOOM_PRESETS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4, 5];
export const MIN_ZOOM = ZOOM_PRESETS[0];
export const MAX_ZOOM = ZOOM_PRESETS[ZOOM_PRESETS.length - 1];
export const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
export const stepZoom = (z: number, dir: 1 | -1) =>
  dir > 0 ? (ZOOM_PRESETS.find((p) => p > z + 1e-6) ?? MAX_ZOOM) : ([...ZOOM_PRESETS].reverse().find((p) => p < z - 1e-6) ?? MIN_ZOOM);
