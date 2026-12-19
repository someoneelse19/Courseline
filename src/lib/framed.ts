// Clickjacking: another site could show Courseline in an invisible frame and have a signed-in student click Delete, Send
// or Submit without seeing it. GitHub Pages cannot send the header that forbids framing (frame-ancestors), so main.tsx
// does not start the app inside another site's frame.

/** Is this page in a frame of another site? (A frame of our own origin, as Microsoft's silent sign-in uses, is fine.) */
export function framedByAnotherSite(win: Window = window): boolean {
  if (win.top === win.self) return false;
  try {
    return win.top?.location.origin !== win.location.origin;
  } catch {
    return true; // the browser does not let another origin's address be read
  }
}

/** What shows instead of the app: one link, which opens Courseline in a tab of its own. */
export function showFramedNotice(root: HTMLElement, address: string, text: string): void {
  const link = document.createElement('a');
  link.href = address;
  link.target = '_blank';
  link.rel = 'noopener';
  link.textContent = text;
  link.className = 'block p-6 text-center text-accent-600 underline';
  root.replaceChildren(link);
}
