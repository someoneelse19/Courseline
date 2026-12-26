import { createContext, Fragment, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { detectLanguage, getLocale, saveLanguage, setLanguage as applyLanguage, type Language } from '../i18n';

interface LanguageValue {
  language: Language;
  /** `inPlace`: without a new start of the screens, so what is typed stays. Only what calls useLanguage is then drawn anew. */
  setLanguage: (language: Language, inPlace?: boolean) => void;
}

const LanguageContext = createContext<LanguageValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setState] = useState<Language>(() => {
    const initial = detectLanguage();
    applyLanguage(initial); // must be set before the first child renders
    return initial;
  });

  const [start, setStart] = useState(0);
  const setLanguage = useCallback((next: Language, inPlace = false) => {
    applyLanguage(next);
    saveLanguage(next);
    setState(next);
    if (!inPlace) setStart((n) => n + 1);
  }, []);

  useEffect(() => {
    document.documentElement.lang = getLocale();
  }, [language]);

  const value = useMemo(() => ({ language, setLanguage }), [language, setLanguage]);

  // Strings are translated with plain t() calls, so changing language remounts the tree
  // to make every one of them re-render. It happens once, when the user picks a language.
  // The sign-in page does without (`inPlace`): it draws itself anew, and everything else comes only after it.
  return (
    <LanguageContext.Provider value={value}>
      <Fragment key={start}>{children}</Fragment>
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used inside <LanguageProvider>');
  return ctx;
}
