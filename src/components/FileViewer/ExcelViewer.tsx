import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { usePhone } from '../../hooks/usePhone';
import { TabBar } from '../TabBar';
import { t } from '../../i18n';
import { readWorkbookStyles, type WorkbookStyles } from '../../lib/xlsxStyles';
import { TimeoutError, withTimeout } from './withTimeout';
import { frameBase, OFFICE_TIMEOUT_MS, OfficeStatus } from './officeRender';
import { MAX_SHEET_ROWS, SheetTable } from './SheetTable';

/** The workbook's sheets: one row that scrolls on a phone (the viewer's third row), as many as it takes elsewhere. */
function SheetTabs({ children }: { children: ReactNode }) {
  return usePhone() ? (
    <TabBar line={false} role="tablist" className="shrink-0 border-b border-separator bg-surface px-2 py-1.5">
      {children}
    </TabBar>
  ) : (
    <div className="flex shrink-0 flex-wrap gap-1" role="tablist">
      {children}
    </div>
  );
}

export function ExcelViewer({ fileUrl, zoom }: { fileUrl: string; zoom: number }) {
  type Book = { xlsx: typeof import('xlsx'); wb: import('xlsx').WorkBook; names: string[]; styles: WorkbookStyles | null };
  const [book, setBook] = useState<Book | null>(null);
  const [active, setActive] = useState(0);
  const [status, setStatus] = useState<{ state: 'loading' } | { state: 'ready' } | { state: 'error'; message: string }>({ state: 'loading' });

  useEffect(() => {
    let cancelled = false;
    setStatus({ state: 'loading' });
    setActive(0);
    (async () => {
      try {
        const bytes = await (await fetch(fileUrl)).arrayBuffer();
        const xlsx = await import('xlsx');
        // sheetRows caps how much is parsed, so a huge workbook can't freeze the page.
        const wb = await withTimeout(Promise.resolve(xlsx.read(bytes, { type: 'array', cellDates: true, sheetRows: MAX_SHEET_ROWS + 1 })), OFFICE_TIMEOUT_MS);
        // Fills, fonts, borders and widths (.xlsx/.xlsm only; other formats show the values without them).
        const styles = await withTimeout(readWorkbookStyles(bytes, MAX_SHEET_ROWS + 1), OFFICE_TIMEOUT_MS).catch((e) => {
          console.warn('[file viewer] spreadsheet formatting skipped', e);
          return null;
        });
        if (cancelled) return;
        const hidden = new Set((wb.Workbook?.Sheets ?? []).filter((s) => s.Hidden).map((s) => s.name));
        const names = wb.SheetNames.filter((n) => !hidden.has(n));
        if (names.length === 0) throw new Error('the workbook has no visible sheets');
        setBook({ xlsx, wb, names, styles });
        setStatus({ state: 'ready' });
      } catch (err) {
        console.warn('[file viewer] spreadsheet failed', err);
        if (!cancelled) setStatus({ state: 'error', message: err instanceof TimeoutError ? 'it took too long to read' : err instanceof Error ? err.message : 'unknown error' });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fileUrl]);

  const sheet = useMemo(() => {
    if (!book) return null;
    const name = book.names[active];
    const ws = book.wb.Sheets[name];
    if (!ws) return null;
    const full = ws['!fullref'] ?? ws['!ref'];
    const total = full ? book.xlsx.utils.decode_range(full).e.r + 1 : 0;
    return { ws, layout: book.styles?.sheets.get(name) ?? null, cut: total > MAX_SHEET_ROWS ? total : 0 };
  }, [book, active]);

  if (status.state !== 'ready' || !book || !sheet) return <OfficeStatus status={status} what="spreadsheet" />;
  return (
    <div className="flex h-full flex-col gap-2 max-md:gap-0">
      {book.names.length > 1 && (
        <SheetTabs>
          {book.names.map((n, i) => (
            <button
              key={n}
              role="tab"
              aria-selected={i === active}
              onClick={() => setActive(i)}
              className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1 text-sm ${
                i === active ? 'bg-accent-600 text-white' : 'bg-fill text-label hover:bg-fill-strong'
              }`}
            >
              {n}
            </button>
          ))}
        </SheetTabs>
      )}
      {/* Always white, as in Excel, so the file's own colors read as they were made (in dark mode too). */}
      <div data-scroll-frame className={`${frameBase} min-h-0 flex-1 bg-white text-black`} style={{ colorScheme: 'light' }}>
        <div style={{ zoom }}>
          <SheetTable xlsx={book.xlsx} ws={sheet.ws} layout={sheet.layout} xfs={book.styles?.xfs ?? []} dxfs={book.styles?.dxfs ?? []} />
        </div>
      </div>
      {sheet.cut > 0 && (
        <p className="shrink-0 text-xs text-muted">
          {t('Showing the first {shown} of {total} rows.', { shown: MAX_SHEET_ROWS.toLocaleString(), total: sheet.cut.toLocaleString() })}
        </p>
      )}
    </div>
  );
}
