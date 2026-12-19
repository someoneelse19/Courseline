/**
 * Did this error come from a piece of the app that would not download? Screens load on demand from files named after
 * their contents, and a deploy replaces them all: a tab opened before it asks for files that are gone. Being offline
 * looks the same. React keeps the failed import, so only a reload helps. Each browser has its own words (Chrome,
 * Firefox, Safari), and Vite's for a stylesheet.
 */
export function isMissingChunk(error: unknown): boolean {
  return /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|unable to preload css/i.test(
    error instanceof Error ? error.message : String(error),
  );
}
