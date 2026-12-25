import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useMedia } from '../hooks/usePhone';
import { applyAccent, isHex } from '../lib/accent';

/** What the student picked; `auto` follows the device, also while the app is open. */
export type ThemeChoice = 'auto' | 'light' | 'dark';

interface ThemeValue {
  choice: ThemeChoice;
  setChoice: (choice: ThemeChoice) => void;
  /** Whether it is dark now: chosen, or the device is. */
  dark: boolean;
  /** Custom accent color as #rrggbb, or null for the default. */
  accent: string | null;
  setAccent: (hex: string | null) => void;
}

const ThemeContext = createContext<ThemeValue | null>(null);

const THEME_KEY = 'theme';
const ACCENT_KEY = 'courseline.accent';
// Computed palette, so the inline script in index.html can apply it before first paint.
const ACCENT_VARS_KEY = 'courseline.accent-vars';

function initialAccent(): string | null {
  try {
    const saved = localStorage.getItem(ACCENT_KEY);
    return isHex(saved) ? saved : null;
  } catch {
    return null;
  }
}

// Keep in sync with the inline script in index.html (prevents a flash on load). That runs first, and there alone a theme
// saved before Automatic existed is dropped, once, when it is the device's own.
function savedChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    /* ignore */
  }
  return 'auto';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [choice, choose] = useState<ThemeChoice>(savedChoice);
  const deviceDark = useMedia('(prefers-color-scheme: dark)');
  const dark = choice === 'auto' ? deviceDark : choice === 'dark';
  const [accent, setAccent] = useState<string | null>(initialAccent);

  useEffect(() => void document.documentElement.classList.toggle('dark', dark), [dark]);

  useEffect(() => {
    const vars = applyAccent(accent);
    try {
      if (accent) localStorage.setItem(ACCENT_KEY, accent);
      else localStorage.removeItem(ACCENT_KEY);
      if (vars) localStorage.setItem(ACCENT_VARS_KEY, JSON.stringify(vars));
      else localStorage.removeItem(ACCENT_VARS_KEY);
    } catch {
      /* ignore */
    }
  }, [accent]);

  // Saved only here, as it is picked: what the device happened to say must not be kept as if it had been.
  const setChoice = useCallback((next: ThemeChoice) => {
    choose(next);
    try {
      if (next === 'auto') localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, next);
    } catch {
      /* ignore: still applied for this visit */
    }
  }, []);
  const value = useMemo(() => ({ choice, setChoice, dark, accent, setAccent }), [choice, setChoice, dark, accent]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
}

/** Whether dark mode is on; false outside <ThemeProvider> (components rendered on their own, as in tests). */
export function useIsDark(): boolean {
  return useContext(ThemeContext)?.dark ?? false;
}
