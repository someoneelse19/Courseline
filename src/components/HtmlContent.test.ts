import { describe, expect, it } from 'vitest';
import { embedKind, isCanvasFileLink, sanitize } from './HtmlContent';

const BASE = 'https://school.test';
const dom = (html: string) => {
  const root = document.createElement('div');
  root.innerHTML = html;
  return root;
};

describe('sanitize: untrusted instructor HTML', () => {
  it('removes scripts, event handlers and javascript: links', () => {
    const out = sanitize('<p onclick="x()">hi</p><script>alert(1)</script><a href="javascript:alert(1)">bad</a><img src="x" onerror="alert(1)">', BASE);
    expect(out).not.toMatch(/<script/i);
    expect(out).not.toMatch(/onclick|onerror/i);
    expect(out).not.toMatch(/javascript:/i);
    expect(out).toContain('hi');
  });

  it('removes objects, and shows an embed from an unknown host as a link to it, not a frame', () => {
    expect(sanitize('<object data="x"></object><embed src="x">', BASE).trim()).toBe('');
    const root = dom(sanitize('<iframe src="https://forms.example.test/f/1" title="Sign-up form" onload="x()"></iframe>', BASE));
    expect(root.querySelector('iframe')).toBeNull();
    const a = root.querySelector('a.canvas-embed')!;
    expect(a.getAttribute('href')).toBe('https://forms.example.test/f/1');
    expect(a.textContent).toBe('Sign-up form');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
    // No title: says where it comes from. A Canvas-relative one points at Canvas.
    expect(dom(sanitize('<iframe src="/courses/1/external_tools/retrieve?url=x"></iframe>', BASE)).querySelector('a')?.textContent).toBe('Embedded content from school.test');
  });

  it('keeps an embedded LibGuides page, sandboxed, with a link to open it in a new tab', () => {
    // As a course page embeds its library guide (Nov 13, 2026).
    const guide =
      '<iframe style="width: 100%; height: 800px;" title="" src="https://lgapi-eu.libapps.com/widget_c.php?site_id=24840&amp;widget_type=9&amp;output_format=3&amp;widget_embed_type=1&amp;guide_id=728860&amp;enable_navigation=1&amp;content_type_id=1&amp;config_id=1771861828743" loading="lazy" allowfullscreen="allowfullscreen" allow="geolocation *; microphone *; camera *; midi *; encrypted-media *; autoplay *; clipboard-write *; display-capture *"></iframe>';
    const root = dom(sanitize(guide, BASE));
    const frame = root.querySelector('iframe')!;
    expect(frame.getAttribute('src')).toContain('https://lgapi-eu.libapps.com/widget_c.php?site_id=24840');
    expect(frame.getAttribute('sandbox')).toContain('allow-forms');
    expect(frame.getAttribute('allow')).not.toMatch(/geolocation|camera|microphone/);
    expect(frame.getAttribute('style')).toContain('height: 800px');
    expect(root.querySelector('a.canvas-embed-open')?.getAttribute('href')).toBe(frame.getAttribute('src'));
  });

  it('keeps an embedded video player from a known host, sandboxed, and nothing else that looks like one', () => {
    // As Canvas's editor saves a Vimeo embed (Oct 31, 2026: a course's "Unit 1 introduction video" page).
    const vimeo =
      '<div style="padding: 56.25% 0 0 0; position: relative;"><iframe style="position: absolute; top: 0; left: 0; width: 100%; height: 100%;" title="Intro" src="https://player.vimeo.com/video/123456789?badge=0&amp;autopause=0&amp;player_id=0&amp;app_id=58479" allow="autoplay; fullscreen; camera; microphone" frameborder="0" onload="steal()"></iframe></div>';
    const frame = dom(sanitize(vimeo, BASE)).querySelector('iframe')!;
    expect(frame.getAttribute('src')).toBe('https://player.vimeo.com/video/123456789?badge=0&autopause=0&player_id=0&app_id=58479');
    expect(frame.getAttribute('sandbox')).toContain('allow-scripts');
    expect(frame.getAttribute('allow')).not.toMatch(/camera|microphone/); // only what a player needs
    expect(frame.hasAttribute('onload')).toBe(false);
    expect(frame.getAttribute('style')).toContain('position: absolute'); // the 16:9 layout survives
    const dropped = [
      '<iframe src="http://player.vimeo.com/video/1"></iframe>', // not https
      '<iframe src="https://player.vimeo.com.evil.test/video/1"></iframe>',
      '<iframe src="https://www.youtube.com/watch?v=abc"></iframe>', // a page, not the player
      '<iframe src="javascript:alert(1)"></iframe>',
      '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
    ];
    for (const html of dropped) expect(dom(sanitize(html, BASE)).querySelector('iframe')).toBeNull();
  });

  it('removes <style> tags with their rules, which would restyle the whole app', () => {
    const out = sanitize('<style>body { display: none } .sidebar { opacity: 0 }</style><p>Read this</p>', BASE);
    expect(out).not.toMatch(/<style|display: none|sidebar/i);
    expect(out).toContain('Read this');
  });

  it('removes position:fixed, which lets content cover the app, and keeps the rest of the style', () => {
    const root = dom(sanitize('<div style="position: fixed; inset: 0; color: red">cover</div><div style="POSITION:FIXED !important">x</div><p style="position: relative">ok</p>', BASE));
    const [cover, shouted, ok] = [...root.querySelectorAll<HTMLElement>('div, p')];
    expect(cover.style.position).toBe('');
    expect(cover.style.color).toBe('red');
    expect(shouted.hasAttribute('style')).toBe(false);
    expect(ok.style.position).toBe('relative');
  });

  it('removes forms and fields, which could pose as the app’s own sign-in, and keeps their text', () => {
    const root = dom(sanitize('<form action="https://evil.test"><p>Session expired</p><input name="token"><input type="password"><textarea>a</textarea><select><option>b</option></select><button>Sign in</button></form>', BASE));
    expect(root.querySelector('form, input, textarea, select, button')).toBeNull();
    expect(root.textContent).toContain('Session expired');
    // A Markdown file's task list keeps its boxes, for show.
    const box = dom(sanitize('<ul><li><input type="checkbox" checked> Read unit 1</li></ul>', BASE)).querySelector('input')!;
    expect(box.hasAttribute('disabled')).toBe(true);
    expect(box.hasAttribute('checked')).toBe(true);
  });

  it('keeps ordinary formatting', () => {
    const root = dom(sanitize('<h2>T</h2><table><tr><td>cell</td></tr></table><ul><li>a</li></ul>', BASE));
    expect(root.querySelector('h2')).not.toBeNull();
    expect(root.querySelector('td')?.textContent).toBe('cell');
  });
});

describe('sanitize: links', () => {
  it('makes root-relative links and images absolute against Canvas', () => {
    const root = dom(sanitize('<a href="/courses/1/conferences/4">p</a><img src="/files/9/preview">', BASE));
    expect(root.querySelector('a')?.getAttribute('href')).toBe('https://school.test/courses/1/conferences/4');
    expect(root.querySelector('img')?.getAttribute('src')).toBe('https://school.test/files/9/preview');
  });

  it('points video and audio placed in a page at Canvas, so they can play', () => {
    const root = dom(sanitize('<video controls poster="/files/9/preview"><source src="/courses/1/files/2/download" type="video/mp4"></video><audio controls src="/courses/1/files/3/download"></audio>', BASE));
    expect(root.querySelector('video')?.getAttribute('poster')).toBe(`${BASE}/files/9/preview`);
    expect(root.querySelector('source')?.getAttribute('src')).toBe(`${BASE}/courses/1/files/2/download`);
    expect(root.querySelector('audio')?.getAttribute('src')).toBe(`${BASE}/courses/1/files/3/download`);
  });

  it('opens normal links in a new tab without leaking the opener', () => {
    const a = dom(sanitize('<a href="https://example.com">x</a>', BASE)).querySelector('a')!;
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('turns Canvas file links into inert links that cannot navigate or download', () => {
    const a = dom(sanitize('<a href="/courses/1/files/201/download?download_frd=1" download="x.pdf" target="_blank">Slides</a>', BASE)).querySelector('a')!;
    expect(a.getAttribute('href')).toBe('#');
    expect(a.hasAttribute('download')).toBe(false);
    expect(a.hasAttribute('target')).toBe(false);
    expect(a.getAttribute('data-canvas-file')).toBe('https://school.test/courses/1/files/201/download?download_frd=1');
  });

  it('points Canvas assignment, quiz and page links at Courseline, in the same tab', () => {
    const root = dom(sanitize('<a href="/courses/1/assignments/7" target="_blank">A</a><a href="https://school.test/courses/1/quizzes/8?module_item_id=2">Q</a><a href="/courses/2/pages/week-1%20intro#top">P</a>', BASE));
    const [a, q, p] = [...root.querySelectorAll('a')];
    expect(a.getAttribute('href')).toBe('/courses/1/assignments/7');
    expect(a.hasAttribute('target')).toBe(false);
    expect(a.getAttribute('data-canvas-href')).toBe('https://school.test/courses/1/assignments/7');
    expect(q.getAttribute('href')).toBe('/courses/1/quizzes/8');
    expect(p.getAttribute('href')).toBe('/courses/2?page=week-1%20intro');
    expect([p.getAttribute('data-canvas-kind'), p.getAttribute('data-canvas-course'), p.getAttribute('data-canvas-page')]).toEqual(['page', '2', 'week-1 intro']);
  });

  it('leaves links to another site’s assignments as ordinary links', () => {
    const a = dom(sanitize('<a href="https://other.test/courses/1/assignments/7">x</a>', BASE)).querySelector('a')!;
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.hasAttribute('data-canvas-kind')).toBe(false);
  });

  it('points discussion, announcement and course-list links at Courseline, and keeps file links for the viewer', () => {
    const root = dom(
      sanitize(
        '<a href="/courses/1/discussion_topics/4">D</a><a href="/courses/1/announcements/5">N</a><a href="/courses/1/assignments">all</a><a href="/courses/1/assignments/syllabus">s</a><a href="/courses/1/modules/items/9">m</a><a href="/courses/1/files/folder/Labs">f</a><a href="/courses/1/files/12">file</a>',
        BASE,
      ),
    );
    const links = [...root.querySelectorAll('a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/courses/1/discussion_topics/4', '/courses/1/announcements/5', '/courses/1/assignments', '/courses/1/syllabus', '/courses/1/modules/items/9', '/courses/1/files', '#']);
    expect(links.map((a) => a.getAttribute('data-canvas-kind'))).toEqual(['discussion', 'announcement', 'section', 'section', 'moduleItem', 'section', null]);
    expect(links[6].getAttribute('data-canvas-file')).toBe('https://school.test/courses/1/files/12');
    for (const a of links) expect(a.hasAttribute('target')).toBe(false);
  });

  it('never lets instructor HTML skip the leaving question; only the “Open in a new tab” under an embed does', () => {
    const root = dom(sanitize('<a href="https://example.com" data-leave-ok>x</a><a href="https://example.com" class="canvas-embed"><span data-leave-label>y</span></a>', BASE));
    expect(root.querySelector('[data-leave-ok], [data-leave-label]')).toBeNull();
    const guide = dom(sanitize('<iframe src="https://lgapi-eu.libapps.com/widget_c.php?site_id=1&guide_id=2"></iframe>', BASE)).querySelector('a.canvas-embed-open');
    expect(guide?.hasAttribute('data-leave-ok')).toBe(true);
  });

  it('strips download attributes from every link', () => {
    expect(dom(sanitize('<a href="https://example.com/f.zip" download>z</a>', BASE)).querySelector('a')?.hasAttribute('download')).toBe(false);
  });
});

describe('embedKind', () => {
  it('knows the Vimeo and YouTube players and LibGuides widgets, and nothing else', () => {
    expect(embedKind('https://player.vimeo.com/video/42?h=abc')).toBe('video');
    expect(embedKind('https://www.youtube.com/embed/dQw4w9WgXcQ')).toBe('video');
    expect(embedKind('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=10')).toBe('video');
    expect(embedKind('https://lgapi-eu.libapps.com/widget_c.php?site_id=1')).toBe('page');
    expect(embedKind('https://lgapi-us.libapps.com/widgets.php?site_id=1')).toBe('page');
    expect(embedKind('https://lgapi-eu.libapps.com/admin.php')).toBeNull();
    expect(embedKind('https://vimeo.com/42')).toBeNull();
    expect(embedKind('https://user:pw@player.vimeo.com/video/42')).toBeNull();
    expect(embedKind(null)).toBeNull();
  });
});

describe('isCanvasFileLink', () => {
  it('matches file links on the Canvas host only', () => {
    expect(isCanvasFileLink('https://school.test/courses/1/files/2', BASE)).toBe(true);
    expect(isCanvasFileLink('/files/2/download', BASE)).toBe(true);
    expect(isCanvasFileLink('https://other.test/files/2', BASE)).toBe(false);
    expect(isCanvasFileLink('https://school.test/courses/1/pages/files', BASE)).toBe(false);
    expect(isCanvasFileLink('https://school.test/files/2', null)).toBe(false);
  });
});
