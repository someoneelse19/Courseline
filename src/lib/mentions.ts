// Naming someone in a discussion reply: "@Name" typed in the plain box becomes the element Canvas looks for
// (`data-mention` with the person's id), and Canvas tells that person.

export interface Mentionable {
  id: number;
  name: string;
}

/** The "@…" being typed at the caret: where it starts and what follows the @, or null. Names have spaces, so it may. */
export function mentionAt(text: string, caret: number, picked: readonly Mentionable[] = []): { start: number; term: string } | null {
  const m = /(?:^|[\s(])@([\p{L}\p{M}\p{N}'’.-]*(?: [\p{L}\p{M}\p{N}'’.-]+){0,3})$/u.exec(text.slice(0, caret));
  if (!m) return null;
  const term = m[1];
  // Already chosen: what comes after the name is the message.
  if (picked.some((p) => term === p.name || term.startsWith(`${p.name} `))) return null;
  return { start: caret - term.length - 1, term };
}

/** `text` with the "@…" at `start` replaced by the person's name, and where the caret goes. */
export function insertMention(text: string, start: number, caret: number, person: Mentionable): { text: string; caret: number } {
  const rest = text.slice(caret);
  const named = `@${person.name}${rest.startsWith(' ') ? '' : ' '}`;
  return { text: text.slice(0, start) + named + rest, caret: start + person.name.length + 2 };
}

/** The HTML of a reply with every "@Name" of the people picked as Canvas writes a mention. Names inside links stay text. */
export function withMentions(html: string, picked: readonly Mentionable[]): string {
  const people = [...picked].sort((a, b) => b.name.length - a.name.length); // "@Ana Ruiz" before "@Ana"
  if (!people.length) return html;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) texts.push(walker.currentNode as Text);
  for (let node of texts) {
    if (node.parentElement?.closest('a, [data-mention]')) continue;
    for (;;) {
      const found = people
        .map((p) => ({ p, at: indexOfName(node.data, p.name) }))
        .filter((f) => f.at >= 0)
        .sort((a, b) => a.at - b.at || b.p.name.length - a.p.name.length)[0];
      if (!found) break;
      const tail = node.splitText(found.at).splitText(found.p.name.length + 1);
      const span = doc.createElement('span');
      span.className = 'mceNonEditable mention';
      span.setAttribute('data-mention', String(found.p.id));
      span.textContent = `@${found.p.name}`;
      tail.previousSibling!.replaceWith(span);
      node = tail;
    }
  }
  return doc.body.innerHTML;
}

/** Where "@name" is in `text` as a whole name ("@Ana" is not in "@Anabel"), or -1. */
function indexOfName(text: string, name: string): number {
  for (let at = text.indexOf(`@${name}`); at >= 0; at = text.indexOf(`@${name}`, at + 1)) {
    if (!/[\p{L}\p{N}]/u.test(text.charAt(at + name.length + 1))) return at;
  }
  return -1;
}
