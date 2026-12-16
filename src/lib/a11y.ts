// Settings → Appearance → Accessibility: higher contrast, and a font made for dyslexic readers (OpenDyslexic, with a
// little more space between letters, words and lines). Saved in this browser (courseline.a11y, exported with the other
// settings) and set on <html> as data-contrast="more" / data-font="dyslexic", which index.css reads. index.html sets
// them before the first paint, as it does the theme.

const KEY = 'courseline.a11y';

export interface A11ySettings {
  contrast: boolean;
  dyslexicFont: boolean;
}

export function loadA11y(): A11ySettings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<A11ySettings> | null;
    return { contrast: saved?.contrast === true, dyslexicFont: saved?.dyslexicFont === true };
  } catch {
    return { contrast: false, dyslexicFont: false };
  }
}

/** Saves the settings (nothing when both are off) and applies them to the page at once. */
export function saveA11y(settings: A11ySettings, root: HTMLElement = document.documentElement): void {
  try {
    if (settings.contrast || settings.dyslexicFont) localStorage.setItem(KEY, JSON.stringify(settings));
    else localStorage.removeItem(KEY);
  } catch {
    /* ignore: still applied for this visit */
  }
  applyA11y(settings, root);
}

export function applyA11y(settings: A11ySettings, root: HTMLElement = document.documentElement): void {
  if (settings.contrast) root.dataset.contrast = 'more';
  else delete root.dataset.contrast;
  if (settings.dyslexicFont) root.dataset.font = 'dyslexic';
  else delete root.dataset.font;
}
