// Sits in front of the site (Cloudflare Worker on courseline.app/*), which GitHub Pages serves.
//
// GitHub Pages cannot do two things the app needs:
// - It answers a deep link (/courses/123) with the app but as "404 not found" (404.html). This makes it a 200.
// - It sends no security headers. This adds them: above all, no other site may show Courseline in a frame.
//
// The Worker is set to fail open: if it breaks or runs out of its free requests, GitHub Pages answers directly and the
// site works as before.

const SECURITY_HEADERS = {
  // Only what a <meta> policy cannot say: the rest of the policy is in index.html (src/lib/csp.ts), and both apply.
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

/** A screen of the app, not a file: the last part of the path has no dot (/assets/x.js, /favicon.svg). */
const isScreen = (path) => !path.slice(path.lastIndexOf('/') + 1).includes('.') && !path.startsWith('/.well-known/');

export default {
  async fetch(request) {
    // Errors are never kept by Cloudflare: during a deploy, a file can be missing for a moment. (This is why /assets/*
    // goes through the Worker too.)
    const res = await fetch(request, { cf: { cacheTtlByStatus: { '400-599': 0 } } });
    const read = request.method === 'GET' || request.method === 'HEAD';
    const found = read && res.status === 404 && isScreen(new URL(request.url).pathname) && (res.headers.get('Content-Type') ?? '').startsWith('text/html');
    const out = new Response(res.body, { status: found ? 200 : res.status, statusText: found ? 'OK' : res.statusText, headers: res.headers });
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) out.headers.set(name, value);
    return out;
  },
};
