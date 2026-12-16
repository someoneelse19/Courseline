import { describe, expect, it } from 'vitest';
import { markdownHtml } from './markdown';

describe('markdownHtml', () => {
  it('draws headings, lists, tables and links', () => {
    const html = markdownHtml('# Lab 2\n\n- one\n- two\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n[docs](https://example.test)');
    expect(html).toContain('<h1>Lab 2</h1>');
    expect(html).toContain('<li>one</li>');
    expect(html).toContain('<td>1</td>');
    expect(html).toContain('<a href="https://example.test">docs</a>');
  });

  it('keeps typed math away from Markdown and hands it on as \\(…\\) and $$…$$', () => {
    const html = markdownHtml('Here $x_1 + y_1 < z$ holds, and\n\n$$\\sum_{i=1}^n a_i$$');
    expect(html).toContain('\\(x_1 + y_1 &lt; z\\)');
    expect(html).toContain('$$\\sum_{i=1}^n a_i$$');
    expect(html).not.toContain('<em>');
  });

  it('leaves prices, escaped dollars and code alone', () => {
    expect(markdownHtml('It costs $5 and $10.')).toContain('$5 and $10');
    const code = markdownHtml('Run `echo $HOME` then\n\n```sh\nexport A=$B$C\n```');
    expect(code).toContain('<code>echo $HOME</code>');
    expect(code).toContain('export A=$B$C');
    expect(code).not.toContain('\\(');
  });
});
