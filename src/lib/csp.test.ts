import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { contentSecurityPolicy, inlineScripts, MONACO_CDN } from './csp';

describe('contentSecurityPolicy', () => {
  const prod = contentSecurityPolicy(false, ['sha256-abc=']);
  const dev = contentSecurityPolicy(true);

  it('blocks plugins, base-URL changes and eval, and allows scripts only from here and the Monaco CDN', () => {
    expect(prod).toContain("object-src 'none'");
    expect(prod).toContain("base-uri 'self'");
    expect(prod).not.toContain("'unsafe-eval'");
    const script = prod.split('; ').find((d) => d.startsWith('script-src'))!;
    expect(script).toContain("'self'");
    expect(script).toContain(MONACO_CDN);
    expect(script).not.toMatch(/ https:( |$)/);
    expect(script).not.toMatch(/cdn\.jsdelivr\.net( |$)/); // the whole CDN would allow anyone's package
  });

  it('a build runs only the inline scripts whose hash is listed; the dev server any', () => {
    const script = (policy: string) => policy.split('; ').find((d) => d.startsWith('script-src'))!;
    expect(script(prod)).toContain("'sha256-abc='");
    expect(script(prod)).not.toContain("'unsafe-inline'");
    expect(script(dev)).toContain("'unsafe-inline'");
  });

  it("finds index.html's inline script, whose hash the build lists", () => {
    const scripts = inlineScripts(readFileSync('index.html', 'utf8'));
    expect(scripts).toHaveLength(1);
    expect(scripts[0]).toContain('better-canvas.');
  });

  it('allows the Monaco version its loader asks for', () => {
    expect(readFileSync('node_modules/@monaco-editor/loader/lib/es/config/index.js', 'utf8')).toContain(`${MONACO_CDN}min/vs`);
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
