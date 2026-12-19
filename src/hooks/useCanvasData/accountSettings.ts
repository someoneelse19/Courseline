// Settings kept in the student's Canvas account (Settings → Account). Token mode only.

import { useApi, useAuth } from '../../context/AuthContext';
import { useQuery } from '../useQuery';

/** The time zone and language of the student's Canvas account. */
export function useRegion() {
  const api = useApi();
  return useQuery('canvasRegion', () => api.getRegion());
}

/** The student's email addresses and phones in Canvas. */
export function useContacts() {
  const api = useApi();
  return useQuery('canvasContacts', () => api.getContacts());
}

/** The access tokens the student made; null where Canvas keeps the list to its own page. */
export function useTokens() {
  const api = useApi();
  return useQuery('canvasTokens', () => api.getTokens());
}

/** The inbox's signature and automatic reply; null where the school has them off, and without a token. */
export function useInboxSettings() {
  const api = useApi();
  const token = useAuth().source === 'token';
  return useQuery(token ? 'inboxSettings' : 'inboxSettings:none', async () => (token ? api.getInboxSettings() : null));
}

/** The signature to put under a message, or null: none set, turned off, or Canvas did not say. */
export function useSignature(): string | null {
  const { data } = useInboxSettings();
  return (data?.useSignature && data.signature?.trim()) || null;
}
