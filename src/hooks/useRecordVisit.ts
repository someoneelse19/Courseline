import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { draftOwner } from '../lib/editorHtml';
import { recordVisit } from '../lib/visits';

/**
 * Adds the page shown to Courseline's own history (lib/visits.ts) once its title is known; again when the address or
 * title changes. Item pages call it: an assignment, an announcement or discussion, a group.
 */
export function useRecordVisit(title: string | null | undefined, context?: string | null): void {
  const { pathname } = useLocation();
  const { baseUrl, user } = useAuth();
  const owner = user ? draftOwner(baseUrl, user.id) : null;
  useEffect(() => {
    if (owner && title) recordVisit(owner, { path: pathname, title, ...(context ? { context } : {}) });
  }, [owner, pathname, title, context]);
}
