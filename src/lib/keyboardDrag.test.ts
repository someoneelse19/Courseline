import { afterEach, describe, expect, it } from 'vitest';
import { holdPage, inEditable, scrollsUnder } from './keyboardDrag';

/** A scroll area `content` px tall shown `shown` px at a time, scrolled `at` px down. */
function area(content: number, shown: number, at = 0) {
  const el = document.body.appendChild(document.createElement('div'));
  el.style.overflowY = 'auto';
  Object.defineProperties(el, {
    scrollHeight: { value: content },
    clientHeight: { value: shown },
    scrollTop: { value: at, writable: true },
  });
  const inside = el.appendChild(document.createElement('p'));
  return { el, inside };
}

afterEach(() => document.body.replaceChildren());

describe('scrollsUnder()', () => {
  it('is false over something with nothing to scroll: one message in a conversation', () => {
    const { inside } = area(300, 400);
    expect(scrollsUnder(inside, 0, 30)).toBe(false);
    expect(scrollsUnder(inside, 0, -30)).toBe(false);
  });
  it('is true only toward what the area can still show', () => {
    const top = area(1200, 400, 0).inside;
    expect(scrollsUnder(top, 0, -30)).toBe(true); // finger up: shows what is below
    expect(scrollsUnder(top, 0, 30)).toBe(false); // already at the top
    const end = area(1200, 400, 800).inside;
    expect(scrollsUnder(end, 0, 30)).toBe(true);
    expect(scrollsUnder(end, 0, -30)).toBe(false);
  });
  it('looks at sideways scrolling for a sideways move', () => {
    const strip = document.body.appendChild(document.createElement('div'));
    strip.style.overflowX = 'auto';
    Object.defineProperties(strip, { scrollWidth: { value: 900 }, clientWidth: { value: 390 }, scrollLeft: { value: 0 } });
    expect(scrollsUnder(strip, -40, 5)).toBe(true);
    expect(scrollsUnder(strip, 40, 5)).toBe(false);
  });
});

describe('inEditable()', () => {
  it('is true inside a field or editable text, and false elsewhere', () => {
    const input = document.body.appendChild(document.createElement('input'));
    const editor = document.body.appendChild(document.createElement('div'));
    editor.setAttribute('contenteditable', 'true');
    const inside = editor.appendChild(document.createElement('strong'));
    const locked = editor.appendChild(document.createElement('span'));
    locked.setAttribute('contenteditable', 'false');
    expect(inEditable(input)).toBe(true);
    expect(inEditable(inside)).toBe(true);
    expect(inEditable(document.body.appendChild(document.createElement('p')))).toBe(false);
    expect(inEditable(null)).toBe(false);
  });
});

describe('holdPage()', () => {
  let release = () => {};
  afterEach(() => release());

  function drag(target: Element, dy: number) {
    const at = (y: number) => ({ touches: [{ clientX: 100, clientY: y }] });
    target.dispatchEvent(Object.assign(new Event('touchstart', { bubbles: true }), at(300)));
    const move = Object.assign(new Event('touchmove', { bubbles: true, cancelable: true }), at(300 + dy));
    target.dispatchEvent(move);
    return move.defaultPrevented;
  }

  it('cancels a drag that would move the page, and leaves one that scrolls an area', () => {
    release = holdPage();
    expect(drag(area(300, 400).inside, 40)).toBe(true);
    expect(drag(area(1200, 400, 0).inside, -40)).toBe(false);
  });
  it('leaves a finger on a field or editable text alone: caret, selection handles, a long draft', () => {
    release = holdPage();
    const box = document.body.appendChild(document.createElement('textarea'));
    expect(drag(box, 40)).toBe(false);
    const editor = document.body.appendChild(document.createElement('div'));
    editor.setAttribute('contenteditable', 'true');
    const line = editor.appendChild(document.createElement('p'));
    line.textContent = 'draft';
    expect(drag(line, 40)).toBe(false);
    expect(drag(line.firstChild as unknown as Element, -40)).toBe(false); // the text itself
  });
  it('lets go once released', () => {
    holdPage()();
    expect(drag(area(300, 400).inside, 40)).toBe(false);
  });
});
