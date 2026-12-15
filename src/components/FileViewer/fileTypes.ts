// Which preview a file gets, from its extension or content type.

export function getFileExtension(fileName: string): string {
  return fileName.split('.').pop()?.toLowerCase() || '';
}

export type FileCategory = 'code' | 'image' | 'pdf' | 'docx' | 'xlsx' | 'pptx' | 'legacy-office' | 'unsupported';

export function getFileTypeCategory(ext: string, contentType?: string): FileCategory {
  const codeExts = ['java', 'js', 'ts', 'py', 'cpp', 'c', 'tsx', 'jsx', 'html', 'css', 'json', 'xml', 'sql', 'go', 'rs', 'php'];
  const imageExts = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp'];
  const type = contentType ?? '';

  if (codeExts.includes(ext)) return 'code';
  if (imageExts.includes(ext)) return 'image';
  if (ext === 'pdf' || type.includes('pdf')) return 'pdf';
  if (['docx', 'docm'].includes(ext) || type.includes('wordprocessingml')) return 'docx';
  if (['xlsx', 'xlsm', 'xls', 'xlsb', 'csv', 'tsv', 'ods'].includes(ext) || /spreadsheetml|ms-excel|text\/csv/.test(type)) return 'xlsx';
  if (['pptx', 'pptm', 'ppsx'].includes(ext) || type.includes('presentationml')) return 'pptx';
  // Pre-2007 binary formats: no browser-side renderer exists for these.
  if (['doc', 'ppt'].includes(ext) || /msword|ms-powerpoint/.test(type)) return 'legacy-office';
  return 'unsupported';
}

export function getMonacoLanguage(ext: string): string {
  const langMap: Record<string, string> = {
    js: 'javascript',
    jsx: 'javascript',
    ts: 'typescript',
    tsx: 'typescript',
    py: 'python',
    cpp: 'cpp',
    c: 'c',
    java: 'java',
    html: 'html',
    css: 'css',
    json: 'json',
    xml: 'xml',
    sql: 'sql',
    go: 'go',
    rs: 'rust',
    php: 'php',
  };
  return langMap[ext] || 'plaintext';
}

export const PREVIEWABLE: FileCategory[] = ['code', 'image', 'pdf', 'docx', 'xlsx', 'pptx'];
