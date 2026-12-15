import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy } from './csp';

describe('contentSecurityPolicy', () => {
  const prod = contentSecurityPolicy(false);
  const dev = contentSecurityPolicy(true);

  it('blocks plugins, base-URL changes and eval, and allows scripts only from here and the Monaco CDN', () => {
    expect(prod).toContain("object-src 'none'");
    expect(prod).toContain("base-uri 'self'");
    expect(prod).not.toContain("'unsafe-eval'");
    const script = prod.split('; ').find((d) => d.startsWith('script-src'))!;
    expect(script).toContain("'self'");
    expect(script).toContain('https://cdn.jsdelivr.net');
    expect(script).not.toMatch(/ https:( |$)/);
  });

  it('lets frames load only from here, the known video players and LibGuides', () => {
    expect(prod).toContain(
      "frame-src 'self' https://player.vimeo.com https://www.youtube.com https://www.youtube-nocookie.com https://lgapi-eu.libapps.com https://lgapi-us.libapps.com https://lgapi-ca.libapps.com https://lgapi-au.libapps.com;",
    );
  });

  it('lets video and audio in a page play from Canvas or any https host', () => {
    expect(prod).toContain("media-src 'self' blob: https:");
  });

  it('only the dev policy talks to the dev server over a websocket', () => {
    expect(dev).toContain('ws://localhost:*');
    expect(prod).not.toContain('ws://');
  });
});
