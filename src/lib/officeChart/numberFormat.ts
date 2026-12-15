// Excel number formats, as far as chart labels need them.

function general(v: number): string {
  if (v === 0) return '0';
  const abs = Math.abs(v);
  if (abs >= 1e11 || abs < 1e-9) return v.toExponential(5).replace(/\.?0+e/, 'E').replace('E+', 'E+').replace(/e/, 'E');
  return String(Number(v.toPrecision(10)));
}

const DATE_TOKEN = /(yyyy|yy|mmmm|mmm|mm|m|dddd|ddd|dd|d|hh|h|ss|s|AM\/PM)/gi;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function formatDate(serial: number, code: string): string {
  const d = new Date(Math.round((serial - 25569) * 86400000));
  const pad = (n: number) => String(n).padStart(2, '0');
  let lastWasHour = false;
  return code.replace(DATE_TOKEN, (tok) => {
    const t = tok.toLowerCase();
    const hourish = lastWasHour;
    lastWasHour = t.startsWith('h');
    switch (t) {
      case 'yyyy': return String(d.getUTCFullYear());
      case 'yy': return pad(d.getUTCFullYear() % 100);
      case 'mmmm': return MONTHS[d.getUTCMonth()];
      case 'mmm': return MONTHS[d.getUTCMonth()].slice(0, 3);
      case 'mm': return hourish ? pad(d.getUTCMinutes()) : pad(d.getUTCMonth() + 1);
      case 'm': return hourish ? String(d.getUTCMinutes()) : String(d.getUTCMonth() + 1);
      case 'dddd': return DAYS[d.getUTCDay()];
      case 'ddd': return DAYS[d.getUTCDay()].slice(0, 3);
      case 'dd': return pad(d.getUTCDate());
      case 'd': return String(d.getUTCDate());
      case 'hh': return pad(d.getUTCHours());
      case 'h': return String(d.getUTCHours());
      case 'ss': return pad(d.getUTCSeconds());
      case 's': return String(d.getUTCSeconds());
      default: return tok;
    }
  });
}

/** A number as an Excel number format shows it (the common shapes: General, 0.00, #,##0, percentages, literals, dates). */
export function formatNumber(v: number, code = 'General'): string {
  if (!Number.isFinite(v)) return '';
  const sections = code.split(';');
  let section = sections[0];
  let value = v;
  if (v < 0 && sections.length > 1) {
    section = sections[1];
    value = -v;
  } else if (v === 0 && sections.length > 2) section = sections[2];
  section = section.replace(/\[[^\]]*\]/g, '').replace(/_./g, '').replace(/\*./g, '');
  if (!section.trim() || /^general$/i.test(section.trim())) return general(v);
  const unquoted = section.replace(/"[^"]*"/g, '');
  if (/[dmyhs]/i.test(unquoted) && !/[0#?]/.test(unquoted)) return formatDate(value, section.replace(/"([^"]*)"/g, '$1').replace(/\\(.)/g, '$1'));
  const m = section.match(/[#0?][#0?,]*(\.[#0?]*)?/);
  if (!m || m.index === undefined) return section.replace(/"([^"]*)"/g, '$1').replace(/\\(.)/g, '$1');
  const literal = (s: string) => s.replace(/"([^"]*)"/g, '$1').replace(/\\(.)/g, '$1');
  const before = literal(section.slice(0, m.index));
  const after = literal(section.slice(m.index + m[0].length));
  const percent = (before + after).includes('%');
  let n = percent ? value * 100 : value;
  const intPart = m[0].split('.')[0];
  const decPart = m[1] ? m[1].slice(1) : '';
  const scale = (intPart.match(/,+$/)?.[0].length ?? 0) * 3; // trailing commas divide by 1000
  if (scale) n /= 10 ** scale;
  const minDec = (decPart.match(/0/g) ?? []).length;
  const maxDec = decPart.length;
  let text = Math.abs(n).toFixed(maxDec);
  if (maxDec > minDec) text = text.replace(new RegExp(`0{1,${maxDec - minDec}}$`), '').replace(/\.$/, '');
  let [whole, frac] = text.split('.');
  if (/,(?=[#0?])/.test(intPart)) whole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const minInt = (intPart.replace(/,/g, '').match(/0/g) ?? []).length;
  if (whole === '0' && minInt === 0 && frac) whole = '';
  const sign = n < 0 && sections.length === 1 ? '-' : '';
  return `${sign}${before}${whole}${frac ? `.${frac}` : ''}${after}`;
}
