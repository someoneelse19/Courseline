// Visual check: screenshots of the main screens on a fake Canvas, in light, dark and phone size, to see what a change
// did to how the app looks.
//
//   npm run visual                         the screenshots, into visual/screens/
//   npm run visual -- --update             ...and keep them as the baseline (visual/baseline/)
//   npm run visual -- --compare            ...and compare them with the baseline: lists the screens that changed, puts a
//                                          picture of each change next to it (<screen>.diff.png, changes in red) and
//                                          exits with 1 when one changed
//   npm run visual -- --only=grades,calendar   only the screens whose name has one of these in it
//   npm run visual -- --dropdowns          every dropdown open instead of the main screens (with any of the others)
//   npm run visual -- --language=es --accent=#16a34a   in another language or accent (names to press stay in English:
//                                          only the screens with nothing to press, or it says what it did not find)
//   npm run visual -- --serve              only serve the app on the fake Canvas, to click through it in a browser
//   npm run visual -- --height=1800        taller windows, for a screen longer than the window
//   npm run visual -- --phone              no screenshots: on each screen at 320 and 390 px wide, lists what is wider
//                                          than the phone (sideways scrolling) and the text fields under 16 px (iOS
//                                          zooms the page in on those when they are tapped); exits with 1 if any
//
// The app runs in a Vite dev server of its own (port 5196 or the next free one, never the usual 5173, and its own cache
// folder) with the fake Canvas of visual/fakeBrowser.ts. Google Chrome draws it headless; another Chrome or Chromium:
// CHROME_PATH=/path/to/it (as for npm run e2e). Nothing leaves the computer: Chrome is started unable to reach any address but the local server.
// Screenshots depend on the computer's fonts and Chrome version, so the baseline is kept per computer and is not
// committed: take it before a change (--update), then compare after it (--compare). See docs/cookbook.md.
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(HERE);
const SCREENS_DIR = join(HERE, 'screens');
const BASELINE_DIR = join(HERE, 'baseline');
// The app's vite.config.ts finds PDF.js and the .env files from the working folder.
process.chdir(ROOT);

/** The screens: a name (for the file), an address, and for some what to press first (a button's text or name), to photograph a dropdown (components/Select.tsx) open. Course 1 is the fake Canvas's course, assignment 5 its lab. */
const SCREENS = [
  ['dashboard', '/'],
  ['courses', '/courses'],
  ['course-home', '/courses/1'],
  ['course-assignments', '/courses/1/assignments'],
  ['course-by-unit', '/courses/1/assignments?view=units'],
  ['assignment', '/courses/1/assignments/5'],
  ['course-grades', '/courses/1/grades'],
  ['course-files', '/courses/1/files'],
  ['course-people', '/courses/1/people'],
  ['course-announcements', '/courses/1/announcements'],
  ['quiz', '/courses/1/quizzes/70/take'],
  ['assignments', '/assignments'],
  ['calendar', '/calendar'],
  ['messages', '/messages'],
  ['groups', '/groups'],
  ['group-page', '/groups/7?more'],
  ['discussions', '/courses/1/discussions?more'],
  ['discussion-page', '/courses/1/discussions/92?more'],
  ['communities', '/communities?more'],
  ['community-page', '/communities/3?more'],
  ['empty-pages', '/courses/1?more=empty&page='],
  ['empty-files', '/courses/1/files?more=empty'],
  ['empty-groups', '/groups?more=empty'],
  ['empty-communities', '/communities?more=empty'],
  ['settings', '/settings'],
  ['settings-account', '/settings?tab=account'],
  ['settings-courses', '/settings?tab=courses'],
  ['settings-appearance', '/settings?tab=appearance'],
  ['dropdown-language', '/settings', ['Language']],
  ['dropdown-long', '/settings?tab=account', ['Time zone']],
  ['dropdown-quiz', '/courses/1/quizzes/70/take', ['Resume attempt', 'Match for Ribosome']],
  ['dropdown-calendar', '/calendar', ['New event', 'Repeats']],
];
/**
 * With --dropdowns, these instead: every other dropdown open, on a fake Canvas with more in it (`?more`, moreData.ts).
 * A name to press ending in "?" is skipped where it is not on the screen (a phone's way there).
 */
const DROPDOWNS = [
  ['period', '/courses/1/grades?more', ['Grading period']],
  ['what-if-letter', '/courses/1/grades?more=letters', ['What-if letter for Lab report'], { phone: false }],
  ['attempt', '/courses/1/assignments/5?more', ['Attempt']],
  ['rubric', '/courses/1/assignments/5?more', ['Whose assessment']],
  ['book-for', '/calendar?more', ['Undated and sign-ups?', 'Book for']],
  ['move-file', '/files?more', ['Move Notes.pdf', 'Move to']],
  ['notifications', '/settings?tab=notifications&more', ['How often to send Grading to sam@school.test']],
  ['new-group', '/groups?more', ['New group', 'Who can join']],
  ['recipient-course', '/messages/new?more', ['Course']],
  ['todo-note', '/?more', ['Add a note', 'Course']],
  ['calendar-note', '/calendar?more', ['New event', 'Note', 'Course']],
  ['discussions-order', '/courses/1/discussions?more', ['Sort discussions']],
  ['welcome', '/?welcome&more', ['Language']],
  ['tour', '/?welcome', ['Show me aroundA short tour of the screens, then your courses.']],
  // Menus and other panels (components/Menu.tsx).
  ['grade-filter', '/courses/1/grades?view=assignments&more', ['Filter assignments'], { computer: false }],
  ['menu-conversation', '/messages', ['Actions for Lab report question'], { phone: false }],
  ['menu-thread', '/messages/501', ['More actions'], { computer: false }],
  ['menu-filter', '/messages', ['All']],
  ['menu-phone', '/', ['Toggle menu'], { computer: false }],
  ['menu-calendar', '/calendar', ['View'], { computer: false }],
  ['menu-editor', '/courses/1/discussions/92?more', ['Write with formatting', 'Blocks']],
  ['menu-editor-table', '/courses/1/discussions/92?more', ['Write with formatting', 'Table']],
  ['menu-editor-link', '/courses/1/discussions/92?more', ['Write with formatting', 'Link (⌘+K)']],
  ['group', '/groups/7?more', []],
  // Closed again on a long name.
  ['long-period', '/courses/1/grades?more', ['Grading period', 'Second term, with the project and the final exam (closed)']],
  ['long-folder', '/files?more', ['Move Notes.pdf', 'Move to', 'My files / Biology / Lab reports and drafts from the first term']],
  ['long-group', '/calendar?more', ['Undated and sign-ups?', 'Book for', 'Project team: how plants make and store energy']],
  ['long-course', '/?more', ['Add a note', 'Course', 'Introduction to Cell Biology, Genetics and Biochemistry for Health Sciences (Group B)']],
  ['long-course-event', '/calendar?more', ['New event', 'Note', 'Course', 'Introduction to Cell Biology, Genetics and Biochemistry for Health Sciences (Group B)']],
];
const VARIANTS = [
  { name: 'light', theme: 'light', width: 1280, height: 800, mobile: false },
  { name: 'dark', theme: 'dark', width: 1280, height: 800, mobile: false },
  { name: 'phone', theme: 'light', width: 390, height: 844, mobile: true },
];
/** A pixel counts as changed when a color channel moved by more than this (0-255)... */
const TOLERANCE = 32;
/** ...and a screen as changed when more pixels than this did: a changed word is a few hundred. */
const MAX_CHANGED_PIXELS = 100;
/** How long a screen may take to finish loading before it is taken as it is (and reported). */
const SETTLE_MS = 20000;

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const value = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const only = args
  .find((a) => a.startsWith('--only='))
  ?.slice('--only='.length)
  .split(',')
  .filter(Boolean);
const all = flag('dropdowns') ? DROPDOWNS : SCREENS;
const screens = only ? all.filter(([name]) => only.some((o) => name.includes(o))) : all;
if (flag('dropdowns')) VARIANTS.push({ name: 'phone-dark', theme: 'dark', width: 390, height: 844, mobile: true });
const height = Number(args.find((a) => a.startsWith('--height='))?.slice('--height='.length));
if (height) for (const v of VARIANTS) v.height = height;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- The app on the fake Canvas -----------------------------------------------------------------------------------

async function startServer() {
  const { createServer } = await import('vite');
  const server = await createServer({
    configFile: join(HERE, 'vite.config.ts'),
    root: ROOT,
    server: { host: '127.0.0.1', port: 5196, strictPort: false },
    logLevel: 'warn',
    clearScreen: false,
  });
  await server.listen();
  const url = server.resolvedUrls?.local[0] ?? `http://127.0.0.1:${server.config.server.port}/`;
  return { server, origin: new URL(url).origin };
}

// --- Chrome, driven over the DevTools protocol ----------------------------------------------------------------------

function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const known = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ];
  const found = known.find((p) => existsSync(p));
  if (!found) throw new Error('Google Chrome was not found: set CHROME_PATH=/path/to/chrome');
  return found;
}

/**
 * Removes Chrome's temporary profile. Its helper processes can still be writing there for a moment after Chrome itself
 * has gone (ENOTEMPTY; rmSync still fails with it after its own `maxRetries`), so it is tried for some seconds. A profile that
 * stays is only said: it is in the system's temporary folder, and what the check found counts, not this.
 */
async function removeProfile(profile) {
  let problem;
  for (const until = Date.now() + 5000; Date.now() < until; await sleep(200)) {
    try {
      return rmSync(profile, { recursive: true, force: true });
    } catch (e) {
      problem = e;
    }
  }
  console.warn(`Could not remove Chrome's temporary profile ${profile}: ${problem.message}`);
}

async function startChrome(origin) {
  const profile = mkdtempSync(join(tmpdir(), 'courseline-visual-'));
  const proc = spawn(
    chromePath(),
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-default-apps',
      '--disable-extensions',
      '--disable-sync',
      '--metrics-recording-only',
      '--mute-audio',
      '--hide-scrollbars',
      '--force-color-profile=srgb',
      '--font-render-hinting=none',
      // Every address but the local server fails, so nothing is sent anywhere (and nothing from the web is drawn).
      `--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE ${new URL(origin).hostname}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  const exited = new Promise((r) => proc.once('exit', r));
  const ws = await new Promise((resolve, reject) => {
    let log = '';
    const timer = setTimeout(() => reject(new Error(`Chrome did not start:\n${log}`)), 30000);
    proc.stderr.on('data', (d) => {
      log += d;
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(log);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    proc.once('error', (e) => (clearTimeout(timer), reject(e)));
    proc.once('exit', (code) => (clearTimeout(timer), reject(new Error(`Chrome stopped (${code}):\n${log}`))));
  });
  return {
    ws,
    close: async () => {
      proc.kill();
      await exited;
      await removeProfile(profile);
    },
  };
}

/** A minimal DevTools protocol client: send(method, params, sessionId), and waits for events. */
async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', () => reject(new Error(`Could not connect to Chrome at ${url}`)), { once: true });
  });
  let next = 0;
  const pending = new Map();
  const listeners = new Set();
  ws.addEventListener('message', (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id === undefined) {
      for (const listener of listeners) listener(msg);
      return;
    }
    const call = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) call?.reject(new Error(`${call.method}: ${msg.error.message}`));
    else call?.resolve(msg.result);
  });
  return {
    send: (method, params = {}, sessionId) =>
      new Promise((resolve, reject) => {
        const id = ++next;
        pending.set(id, { resolve, reject, method });
        ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
      }),
    on: (listener) => (listeners.add(listener), () => listeners.delete(listener)),
    close: () => ws.close(),
  };
}

/** Run in every page before the app: the theme and language, and no animations, so a screen is the same every time. */
const pageSetup = () => `
  try {
    localStorage.setItem('courseline.language', ${JSON.stringify(value('language') ?? 'en')});
    ${value('accent') ? `localStorage.setItem('courseline.accent', ${JSON.stringify(value('accent'))});` : ''}
  } catch {}
  addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style');
    style.textContent = '*, *::before, *::after { animation-duration: 0s !important; animation-delay: 0s !important; animation-iteration-count: 1 !important; transition-duration: 0s !important; transition-delay: 0s !important; caret-color: transparent !important; }';
    document.head.append(style);
  });
`;

/** True once the screen has drawn: no spinner, fonts and pictures loaded, three checks in a row. */
async function settle(send) {
  const drawn = `(async () => {
    await document.fonts.ready;
    return !!document.querySelector('#root > *') && !document.querySelector('.animate-spin, .animate-pulse') && [...document.images].every((i) => i.complete);
  })()`;
  const until = Date.now() + SETTLE_MS;
  for (let quiet = 0; Date.now() < until; await sleep(150)) {
    const { result } = await send('Runtime.evaluate', { expression: drawn, awaitPromise: true, returnByValue: true });
    quiet = result?.value === true ? quiet + 1 : 0;
    if (quiet === 3) return true;
  }
  return false;
}

/** Opens one screen in a new tab and photographs it. Also returns what the page logged as errors. */
async function shoot(cdp, origin, variant, path, { probe, presses = [] } = {}) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => cdp.send(method, params, sessionId);
  const errors = [];
  const stop = cdp.on((msg) => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
  });
  try {
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: variant.width, height: variant.height, deviceScaleFactor: 1, mobile: variant.mobile });
    if (variant.mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Emulation.setTimezoneOverride', { timezoneId: 'Europe/Madrid' });
    await send('Emulation.setLocaleOverride', { locale: 'en-US' });
    await send('Emulation.setEmulatedMedia', {
      features: [
        { name: 'prefers-color-scheme', value: variant.theme },
        { name: 'prefers-reduced-motion', value: 'reduce' },
      ],
    });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: pageSetup() });
    const loaded = new Promise((resolve) => {
      const off = cdp.on((msg) => msg.sessionId === sessionId && msg.method === 'Page.loadEventFired' && (off(), resolve()));
    });
    await send('Page.navigate', { url: origin + path });
    await Promise.race([loaded, sleep(SETTLE_MS)]);
    const settled = await settle(send);
    for (const asked of presses) {
      const name = asked.replace(/\?$/, '');
      const press = `(() => {
        const button = [...document.querySelectorAll('button, [role=option]')].find((b) => [b.getAttribute('aria-label'), b.textContent.trim()].includes(${JSON.stringify(name)}));
        button?.scrollIntoView({ block: 'center' });
        button?.click();
        return !!button;
      })()`;
      const { result } = await send('Runtime.evaluate', { expression: press, returnByValue: true });
      if (!result?.value && name === asked) errors.push(`No button "${name}" on the page`);
      await sleep(300);
      await settle(send);
    }
    if (probe) {
      const { result } = await send('Runtime.evaluate', { expression: probe, returnByValue: true });
      return { found: result?.value, settled, errors };
    }
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    return { png: Buffer.from(data, 'base64'), settled, errors };
  } finally {
    stop();
    await cdp.send('Target.closeTarget', { targetId });
  }
}

/**
 * Run in a screen for --phone: the outermost elements that reach past the sides of the window (and are not inside
 * something that scrolls or clips sideways), the sideways scroll areas, and the text fields smaller than 16 px.
 */
const PHONE_PROBE = `(() => {
  const vw = document.documentElement.clientWidth;
  const name = (el) => {
    const cls = typeof el.className === 'string' ? el.className.trim().split(/\\s+/).slice(0, 8).join('.') : '';
    const text = (el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 40);
    return el.tagName.toLowerCase() + (cls ? '.' + cls : '') + (text ? ' "' + text + '"' : '');
  };
  const clipsSideways = (el) => getComputedStyle(el).overflowX !== 'visible';
  const wide = [];
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || (r.right <= vw + 1 && r.left >= -1)) continue;
    if (getComputedStyle(el).position === 'fixed' && (r.right <= 0 || r.left >= vw)) continue;
    let up = el.parentElement, inside = false;
    for (; up && up !== document.body; up = up.parentElement) {
      // <main> cuts off what is too wide on a phone: that is what to look for, not a strip that scrolls.
      if (up.tagName !== 'MAIN' && clipsSideways(up)) { inside = true; break; }
      const p = up.getBoundingClientRect();
      if (p.right > vw + 1 || p.left < -1) { inside = true; break; }
    }
    if (!inside) wide.push(name(el) + ' (' + Math.round(r.left) + ' to ' + Math.round(r.right) + ')');
  }
  const strips = [];
  for (const el of document.querySelectorAll('body *')) {
    const o = getComputedStyle(el).overflowX;
    if ((o === 'auto' || o === 'scroll') && el.scrollWidth > el.clientWidth + 1 && el.clientHeight > 0) strips.push(name(el) + ' (' + el.clientWidth + ' shows ' + el.scrollWidth + ')');
  }
  const small = [];
  const fields = 'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=color]):not([type=hidden]):not([type=button]):not([type=submit]), textarea, select, [role=combobox], [contenteditable=""], [contenteditable=true]';
  for (const el of document.querySelectorAll(fields)) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || el.readOnly || el.disabled) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < 16) small.push(name(el) + ' (' + size + ' px)');
  }
  return { page: document.documentElement.scrollWidth > vw ? document.documentElement.scrollWidth : 0, wide, strips, small };
})()`;

// --- PNG, just what Chrome's screenshots use (8-bit RGB or RGBA, not interlaced) ----------------------------------

function decodePng(buf) {
  let width = 0;
  let height = 0;
  let channels = 0;
  const idat = [];
  for (let pos = 8; pos < buf.length; ) {
    const length = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    const body = buf.subarray(pos + 8, pos + 8 + length);
    if (type === 'IHDR') {
      [width, height] = [body.readUInt32BE(0), body.readUInt32BE(4)];
      if (body[8] !== 8 || (body[9] !== 2 && body[9] !== 6) || body[12] !== 0) throw new Error('Not a PNG this check reads (8-bit RGB or RGBA)');
      channels = body[9] === 6 ? 4 : 3;
    } else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
    pos += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const data = Buffer.alloc(width * height * 4);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? line[x - channels] : 0;
      const b = prev[x];
      const c = x >= channels ? prev[x - channels] : 0;
      if (filter === 1) line[x] += a;
      else if (filter === 2) line[x] += b;
      else if (filter === 3) line[x] += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
        line[x] += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
    }
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      data[at] = line[x * channels];
      data[at + 1] = line[x * channels + 1];
      data[at + 2] = line[x * channels + 2];
      data[at + 3] = channels === 4 ? line[x * channels + 3] : 255;
    }
    prev = line;
  }
  return { width, height, data };
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, body) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])));
  return Buffer.concat([head, body, crc]);
}
function encodePng({ width, height, data }) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bits per channel
  header[9] = 6; // RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) data.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk('IHDR', header), pngChunk('IDAT', deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0))]);
}

/** How many pixels changed, and a picture of the new screen faded with the changed pixels in red. */
function compare(before, after) {
  if (before.width !== after.width || before.height !== after.height) return { changed: Infinity, picture: null };
  const picture = Buffer.alloc(after.data.length);
  let changed = 0;
  for (let i = 0; i < after.data.length; i += 4) {
    const delta = Math.max(Math.abs(before.data[i] - after.data[i]), Math.abs(before.data[i + 1] - after.data[i + 1]), Math.abs(before.data[i + 2] - after.data[i + 2]));
    if (delta > TOLERANCE) {
      changed++;
      picture.set([255, 0, 0, 255], i);
    } else {
      const faded = 255 - Math.round((255 - (after.data[i] + after.data[i + 1] + after.data[i + 2]) / 3) * 0.3);
      picture.set([faded, faded, faded, 255], i);
    }
  }
  return { changed, picture: { width: after.width, height: after.height, data: picture } };
}

// --- The run ----------------------------------------------------------------------------------------------------

const { server, origin } = await startServer();
if (flag('phone')) {
  let failed = false;
  const chrome = await startChrome(origin);
  try {
    const cdp = await connect(chrome.ws);
    await shoot(cdp, origin, VARIANTS[0], '/', { probe: 'true' });
    for (const width of [320, 390]) {
      const variant = { name: `phone-${width}`, theme: 'light', width, height: 700, mobile: true };
      for (const [name, path, presses, { phone = true } = {}] of screens) {
        if (!phone) continue;
        const { found, settled } = await shoot(cdp, origin, variant, path, { probe: PHONE_PROBE, presses });
        const lines = [
          ...(found.page ? [`the page is ${found.page} px wide`] : []),
          ...found.wide.map((w) => `wider than the phone: ${w}`),
          ...found.small.map((w) => `field under 16 px: ${w}`),
        ];
        if (lines.length) failed = true;
        const strips = flag('strips') ? found.strips.map((w) => `scrolls sideways: ${w}`) : [];
        console.log(`  ${name} at ${width}${settled ? '' : ' (still loading)'}: ${lines.length ? '' : 'fine'}${[...lines, ...strips].map((l) => `\n    ${l}`).join('')}`);
      }
    }
    cdp.close();
  } finally {
    await chrome.close();
    await server.close();
  }
  process.exit(failed ? 1 : 0);
} else if (flag('serve')) {
  console.log(`The app on the fake Canvas: ${origin}/ (Ctrl+C to stop)`);
} else {
  let failed = false;
  const chrome = await startChrome(origin);
  try {
    const cdp = await connect(chrome.ws);
    mkdirSync(SCREENS_DIR, { recursive: true });
    for (const file of readdirSync(SCREENS_DIR)) if (file.endsWith('.png')) rmSync(join(SCREENS_DIR, file));
    // The first load also has Vite prepare the app's modules; one load first keeps that out of the screenshots.
    await shoot(cdp, origin, VARIANTS[0], '/');
    const unsettled = [];
    const taken = [];
    for (const variant of VARIANTS) {
      for (const [name, path, presses, { phone = true, computer = true } = {}] of screens) {
        if (variant.mobile ? !phone : !computer) continue;
        const file = `${name}.${variant.name}.png`;
        const { png, settled, errors } = await shoot(cdp, origin, variant, path, { presses });
        writeFileSync(join(SCREENS_DIR, file), png);
        taken.push(file);
        if (!settled) unsettled.push(file);
        console.log(`  ${file}${settled ? '' : ' (still loading after 20 s)'}${errors.length ? `\n    errors on the page: ${[...new Set(errors)].join('\n    ')}` : ''}`);
      }
    }
    cdp.close();
    console.log(`${taken.length} screenshots in ${SCREENS_DIR}`);
    if (unsettled.length) console.log(`Still loading when taken: ${unsettled.join(', ')}`);

    if (flag('update')) {
      mkdirSync(BASELINE_DIR, { recursive: true });
      // A full run replaces the baseline; one with --only or --dropdowns, just its screens.
      if (!only && !flag('dropdowns')) for (const file of readdirSync(BASELINE_DIR)) rmSync(join(BASELINE_DIR, file), { force: true });
      for (const file of taken) copyFileSync(join(SCREENS_DIR, file), join(BASELINE_DIR, file));
      console.log(`Kept as the baseline in ${BASELINE_DIR}`);
    } else if (flag('compare')) {
      if (!existsSync(BASELINE_DIR)) throw new Error('No baseline yet: take one with --update first');
      const changed = [];
      const added = [];
      for (const file of taken) {
        const old = join(BASELINE_DIR, file);
        if (!existsSync(old)) {
          added.push(file);
          continue;
        }
        const result = compare(decodePng(readFileSync(old)), decodePng(readFileSync(join(SCREENS_DIR, file))));
        if (result.changed <= MAX_CHANGED_PIXELS) continue;
        changed.push(`${file} (${result.changed === Infinity ? 'a different size' : `${result.changed} pixels`})`);
        if (result.picture) writeFileSync(join(SCREENS_DIR, file.replace(/\.png$/, '.diff.png')), encodePng(result.picture));
      }
      if (added.length) console.log(`Not in the baseline: ${added.join(', ')}`);
      if (changed.length) {
        failed = true;
        console.log(`Changed since the baseline (pictures of the changes: *.diff.png in ${SCREENS_DIR}):\n  ${changed.join('\n  ')}`);
      } else console.log('No screen changed since the baseline.');
    }
  } finally {
    await chrome.close();
    await server.close();
  }
  process.exit(failed ? 1 : 0);
}
