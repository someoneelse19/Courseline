# HTML sanitization and file links (`HtmlContent.tsx`)

`sanitize(html, baseUrl)` runs DOMPurify with the HTML profile (this removes scripts, event handlers, iframes,
`javascript:` URLs). One kind of iframe is kept: an embedded **video player** (`isVideoEmbed`: https, and a player
address on one of `VIDEO_EMBEDS` in `lib/csp.ts`: Vimeo's `player.vimeo.com/video/<id>`, YouTube's `/embed/<id>` on
`www.youtube.com` or `www.youtube-nocookie.com`), so a page that is only a video (seen Oct 31, 2026: a course's "Unit 1
introduction video", a Vimeo embed) shows it. Any other iframe is removed whole (`uponSanitizeElement`); a kept one gets
`sandbox` (scripts, same-origin, presentation, popups), a fixed `allow` (autoplay, fullscreen, picture-in-picture,
encrypted-media), `referrerpolicy` and `loading="lazy"`, and keeps its `style` (Canvas's 16:9 wrapper). The CSP's
`frame-src` allows only those hosts. MathML is kept (DOMPurify's `mathMl` profile) and drawn by the browser. `<style>` tags are removed with their rules (`FORBID_TAGS`), since a rule there would restyle the whole app, not just
the content. A post-sanitize hook then:

- removes `position: fixed` from inline styles (the rest of the style stays);
- makes relative URLs absolute (Canvas uses root-relative links that would otherwise resolve against *our* origin):
  links, and the `src` of images, `<video>`, `<audio>`, `<source>` and `<track>` (and a video's `poster`), which the
  CSP's `media-src 'self' blob: https:` lets play;
- removes `download` attributes;
- turns links to Canvas files into `href="#"` + `data-canvas-file` (so they cannot navigate or download);
- points links to this Canvas's assignments, quizzes and pages, one unit item (`/modules/items/:id`, looked up when it
  opens), and groups with their discussions and announcements (`/groups/:id…`) (`canvasLink` in `lib/html.ts`) at the app's own route
  (`/courses/<id>/assignments/<aid>`, `/courses/<id>/quizzes/<qid>`, `/courses/<id>?page=<slug>`), same tab, with
  `data-canvas-kind` (and `data-canvas-course` / `data-canvas-page` for a page) and the Canvas address in
  `data-canvas-href`. A plain click is routed in place (`useNavigate`); a modified click (new tab) keeps the browser's
  behavior, and the app's own address works there;
- opens other links in a new tab with `rel="noopener noreferrer"`.

`HtmlContent`'s click handler then sends file links to the viewer. **If you render Canvas HTML anywhere, use this
component.**

## Content stays in its box

Posts come from classmates too, so content must not be able to draw over the app (a fake "paste your token" box).
`.canvas-html` in `index.css` has `contain: paint`: whatever the content positions, by its own style or with one of the
app's class names (`class="fixed inset-0"`), is clipped to the box. Do not remove it; jsdom cannot test it (checked in
Chrome on a build, Dec 19, 2026). Forms, buttons and fields are removed and their text kept. Only a checkbox stays,
disabled, for a Markdown file's task list.

## Typed math

Canvas shows LaTeX typed between `\(…\)` (inline), `\[…\]` or `$$…$$` (display) with MathJax. `HtmlContent` draws it
with KaTeX **after** sanitizing (`renderTypedMath` in `lib/math.ts`): only text outside `pre`, `code` and existing math is
read, and KaTeX runs in its safe mode (`trust: false`, so no `\href`, `\url`, `\includegraphics` or `\html…`
commands; limits on size and macro expansion). A formula KaTeX cannot read is shown as its source, in red. KaTeX and
its stylesheet load the first time something on screen has a delimiter (`hasTypedMath`), so other screens do not pay
for it. Equations made with Canvas's equation editor are images (`img.equation_image`) and need none of this.
