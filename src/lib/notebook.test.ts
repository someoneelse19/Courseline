import { describe, expect, it } from 'vitest';
import { readNotebook } from './notebook';

describe('readNotebook', () => {
  it('reads nbformat 4 cells: text, code with its outputs, and errors without terminal colors', () => {
    const nb = readNotebook({
      nbformat: 4,
      metadata: { kernelspec: { language: 'python' } },
      cells: [
        { cell_type: 'markdown', source: ['# Results\n', 'See $x_1$.'] },
        {
          cell_type: 'code',
          execution_count: 3,
          source: ['import pandas as pd\n', 'df.head()'],
          outputs: [
            { output_type: 'stream', name: 'stdout', text: ['loaded\n'] },
            { output_type: 'stream', name: 'stderr', text: 'warning\n' },
            { output_type: 'execute_result', data: { 'text/html': ['<table><tr><td>1</td></tr></table>'], 'text/plain': ['   a\n0  1'] } },
            { output_type: 'display_data', data: { 'image/png': 'iVBOR\nw0KGgo=', 'text/plain': ['<Figure>'] } },
            { output_type: 'error', ename: 'ValueError', evalue: 'bad', traceback: ['\u001b[0;31mValueError\u001b[0m: bad'] },
          ],
        },
        { cell_type: 'code', execution_count: null, source: 'x = 1', outputs: [] },
        { cell_type: 'raw', source: 'raw text' },
      ],
    });
    expect(nb.language).toBe('python');
    expect(nb.cells[0]).toEqual({ kind: 'markdown', source: '# Results\nSee $x_1$.' });
    const code = nb.cells[1];
    expect(code.kind === 'code' && code.count).toBe(3);
    expect(code.kind === 'code' && code.source).toBe('import pandas as pd\ndf.head()');
    expect(code.kind === 'code' && code.outputs).toEqual([
      { kind: 'text', text: 'loaded\n', error: false },
      { kind: 'text', text: 'warning\n', error: true },
      { kind: 'html', html: '<table><tr><td>1</td></tr></table>' },
      { kind: 'image', src: 'data:image/png;base64,iVBORw0KGgo=' },
      { kind: 'text', text: 'ValueError: bad', error: true },
    ]);
    expect(nb.cells[2]).toEqual({ kind: 'code', source: 'x = 1', count: null, outputs: [] });
    expect(nb.cells[3]).toEqual({ kind: 'raw', source: 'raw text' });
  });

  it("reads nbformat 3's worksheets, heading cells and outputs", () => {
    const nb = readNotebook({
      nbformat: 3,
      metadata: { language: 'julia' },
      worksheets: [
        {
          cells: [
            { cell_type: 'heading', level: 2, source: 'Plots' },
            { cell_type: 'code', prompt_number: 1, input: ['plot(x)'], outputs: [{ output_type: 'pyout', png: 'AAAA', text: ['Plot'] }, { output_type: 'pyerr', ename: 'E', evalue: 'v', traceback: [] }] },
          ],
        },
      ],
    });
    expect(nb.language).toBe('julia');
    expect(nb.cells[0]).toEqual({ kind: 'markdown', source: '## Plots' });
    expect(nb.cells[1]).toEqual({ kind: 'code', source: 'plot(x)', count: 1, outputs: [{ kind: 'image', src: 'data:image/png;base64,AAAA' }, { kind: 'text', text: 'E: v', error: true }] });
  });

  it('refuses what is not a notebook', () => {
    expect(() => readNotebook({ hello: 'world' })).toThrow();
    expect(() => readNotebook(null)).toThrow();
  });
});
