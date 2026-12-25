// Whose token is saved: the Canvas user id, so that logging out before Canvas has answered (context/AuthContext.tsx,
// `unreachable`) still finds this student's unsent drafts and leaves another's alone. Forgotten with the token.
const KEY = 'courseline.user';

export function savedUserId(): string | undefined {
  try {
    return localStorage.getItem(KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

export function saveUserId(id: number | null): void {
  try {
    if (id === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, String(id));
  } catch {
    /* storage unavailable: no drafts are kept there either */
  }
}
