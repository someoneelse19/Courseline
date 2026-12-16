// The app's own Vite config, plus the fake Canvas (fakeBrowser.ts) loaded before the app and a fixed clock setting (the
// 12/24-hour clock and first weekday otherwise come from this computer), so every run draws the same screens. Used by
// check.mjs; nothing here is part of the app.
import { fileURLToPath } from 'node:url';
import type { ConfigEnv, Plugin, UserConfig } from 'vite';
import appConfig from '../vite.config';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const FIXED_CLOCK = JSON.stringify({ locale: 'en-US', hourCycle: 'h12', firstDay: 1 }).replace(/"/g, '&quot;');

const fakeCanvas: Plugin = {
  name: 'courseline-visual-fake-canvas',
  transformIndexHtml: {
    order: 'post',
    handler: (html) => ({
      html: html.replace(/<meta name="courseline-clock" content="[^"]*" \/>/, `<meta name="courseline-clock" content="${FIXED_CLOCK}" />`),
      tags: [{ tag: 'script', attrs: { type: 'module', src: '/visual/fakeBrowser.ts' }, injectTo: 'head-prepend' }],
    }),
  },
};

export default async (env: ConfigEnv): Promise<UserConfig> => {
  const base = (typeof appConfig === 'function' ? await appConfig(env) : await appConfig) as UserConfig;
  return {
    ...base,
    plugins: [...(base.plugins ?? []), fakeCanvas],
    // Not the .env files: no real Canvas address or token in this app (there is no .env in visual/).
    envDir: HERE,
    // Its own prepared modules, so the student's own dev server (its cache in node_modules/.vite) is left alone.
    cacheDir: fileURLToPath(new URL('../node_modules/.vite-visual', import.meta.url)),
    server: { ...base.server, proxy: undefined, open: false },
  };
};
