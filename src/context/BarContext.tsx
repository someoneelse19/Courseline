import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { usePhone } from '../hooks/usePhone';

// On a phone the title of the page stands in the top bar (components/Header.tsx) instead of "Courseline", so the page
// itself starts with what it has to say. The page still draws its title, and says it here with BarTitle: it is only shown
// in the bar, so it comes and goes with the page. On a wider screen it stays where it is written.

interface Bar {
  /** The places in the bar, once it is drawn. */
  title: HTMLElement | null;
  action: HTMLElement | null;
  setTitle: (el: HTMLElement | null) => void;
  setAction: (el: HTMLElement | null) => void;
  /** A page has its title in the bar: without one, the bar says something itself. */
  titled: boolean;
  /** Says that there is a title, until what it returns is called. */
  claim: () => () => void;
}
const BarContext = createContext<Bar | null>(null);

export function BarProvider({ children }: { children: ReactNode }) {
  const [title, setTitle] = useState<HTMLElement | null>(null);
  const [action, setAction] = useState<HTMLElement | null>(null);
  const [titles, setTitles] = useState(0);
  const claim = useCallback(() => {
    setTitles((n) => n + 1);
    return () => setTitles((n) => n - 1);
  }, []);
  const value = useMemo(() => ({ title, action, setTitle, setAction, titled: titles > 0, claim }), [title, action, titles, claim]);
  return <BarContext.Provider value={value}>{children}</BarContext.Provider>;
}

/** For the bar itself. */
export const useBar = (): Bar | null => useContext(BarContext);

/** The title of the page (an <h1>, and what stands beside it): in the top bar on a phone, else right here. */
export function BarTitle({ children }: { children: ReactNode }) {
  const bar = useBar();
  const up = usePhone() && !!bar;
  const claim = bar?.claim;
  // Before the screen is drawn, so the bar never shows its own words for a moment.
  useLayoutEffect(() => (up ? claim?.() : undefined), [up, claim]);
  if (!up) return children;
  return bar.title && createPortal(children, bar.title);
}

/**
 * The button of the page's title row, or two: in the top bar on a phone, else right here. Only buttons, never a form they
 * open: turning the phone moves them, and they start anew.
 */
export function BarAction({ children }: { children: ReactNode }) {
  const bar = useBar();
  if (!usePhone() || !bar) return children;
  return bar.action && createPortal(children, bar.action);
}
