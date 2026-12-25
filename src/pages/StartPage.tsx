import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useAutoRetry } from '../hooks/useAutoRetry';
import { LoginPage } from './LoginPage';
import { UnreachablePage } from './UnreachablePage';

/**
 * What shows instead of the app: the sign-in form, or "You are still signed in" while Canvas cannot be asked about the
 * saved token. One component for both, so the form opened from the second stays, with what is typed in it, when Canvas
 * rejects the saved token meanwhile: it only gets the reason, and loses its way back.
 */
export function StartPage() {
  const { status, startError, checking, retry, stopRetry, resume } = useAuth();
  const [form, setForm] = useState(false);
  const unreachable = status === 'unreachable';
  // Not while a new token is being typed: the form would go from under it.
  useAutoRetry({ error: startError, trying: checking, paused: form || !unreachable, retry });

  if (form || !unreachable) return <LoginPage onBack={unreachable ? () => setForm(false) : (resume ?? undefined)} />;
  return (
    <UnreachablePage
      onOtherToken={() => {
        stopRetry();
        setForm(true);
      }}
    />
  );
}
