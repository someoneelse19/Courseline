import katex from 'katex';
import { describe, expect, it } from 'vitest';
import { sanitize } from '../components/HtmlContent';
import { hasTypedMath, renderTypedMath, splitMath } from './math';

const dom = (html: string) => {
  const root = document.createElement('div');
  root.innerHTML = html;
  return root;
};

describe('splitMath', () => {
  it('finds inline and display math in order', () => {
    expect(splitMath('Solve \\(x^2 = 4\\) and then $$y = 2$$ or \\[z\\].')).toEqual([
      { text: 'Solve ' },
      { tex: 'x^2 = 4', display: false },
      { text: ' and then ' },
      { tex: 'y = 2', display: true },
      { text: ' or ' },
      { tex: 'z', display: true },
      { text: '.' },
    ]);
  });
  it('leaves an unclosed delimiter, and an empty $$…$$, as text', () => {
    expect(splitMath('Price list: $$ $$ and more')).toEqual([{ text: 'Price list: $$ $$ and more' }]);
    expect(splitMath('Open \\( never closed')).toEqual([{ text: 'Open \\( never closed' }]);
  });
});

describe('renderTypedMath', () => {
  it('draws typed LaTeX with KaTeX, keeping the text around it', () => {
    const root = dom(renderTypedMath(sanitize('<p>Area: \\(\\pi r^2\\) units</p>', null), katex));
    expect(root.querySelector('.katex')).not.toBeNull();
    expect(root.querySelector('annotation')?.textContent).toBe('\\pi r^2');
    expect(root.textContent).toContain('Area:');
    expect(root.textContent).not.toContain('\\(');
  });
  it('leaves code blocks alone', () => {
    const html = '<pre>\\(not math\\)</pre><code>$$x$$</code>';
    expect(renderTypedMath(html, katex)).toBe(html);
  });
  it('never lets a formula add links, classes or markup of its own', () => {
    // The &lt;…&gt; is text the sanitizer kept as text: KaTeX must write it out escaped, not as an element.
    const root = dom(renderTypedMath(sanitize('<p>\\(\\href{javascript:alert(1)}{x} \\htmlClass{evil}{y} \\text{&lt;img src=x onerror=alert(1)&gt;}\\)</p>', null), katex));
    expect(root.querySelector('.katex')).not.toBeNull();
    expect(root.querySelector('a, img, .evil')).toBeNull();
    // Shown as text (a refused \\href is drawn as its source, in red), never as an attribute.
    const attributes = [...root.querySelectorAll('*')].flatMap((el) => [...el.attributes].map((a) => `${a.name}=${a.value}`));
    expect(attributes.filter((a) => /^on|^href|javascript:/i.test(a))).toEqual([]);
  });
  it('is quick to say there is nothing to do', () => {
    expect(hasTypedMath('<p>$5 and $10</p>')).toBe(false);
    expect(renderTypedMath('<p>$5</p>', katex)).toBe('<p>$5</p>');
  });
});

describe('sanitize keeps MathML', () => {
  it('keeps a MathML formula and still removes what is dangerous in it', () => {
    const root = dom(sanitize('<math><mi>x</mi><mo>+</mo><mn>1</mn><maction actiontype="statusline" onclick="alert(1)">y</maction></math>', null));
    expect(root.querySelector('math mi')?.textContent).toBe('x');
    expect(root.innerHTML).not.toMatch(/onclick|maction/);
  });
});
