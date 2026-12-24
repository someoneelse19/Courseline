/** The commit this build was made from (deploy.yml sets it), shortened; "dev" on a computer. */
export const VERSION = (import.meta.env.VITE_COMMIT ?? '').slice(0, 7) || 'dev';
