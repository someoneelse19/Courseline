// Which preview a file gets, from its extension or content type.

export function getFileExtension(fileName: string): string {
  return fileName.split('.').pop()?.toLowerCase() || '';
}

export type FileCategory = 'code' | 'text' | 'markdown' | 'notebook' | 'video' | 'audio' | 'image' | 'pdf' | 'docx' | 'xlsx' | 'pptx' | 'legacy-office' | 'unsupported';

// .m is MATLAB's (and Octave's) script, shown as code with line numbers like the rest.
const CODE_EXTS = ['java', 'js', 'ts', 'py', 'cpp', 'c', 'h', 'hpp', 'cs', 'tsx', 'jsx', 'html', 'css', 'json', 'xml', 'sql', 'go', 'rs', 'php', 'm', 'r', 'kt', 'swift', 'rb', 'sh', 'yml', 'yaml', 'ini', 'toml', 'tex'];
const TEXT_EXTS = ['txt', 'log', 'text'];
const VIDEO_EXTS = ['mp4', 'm4v', 'webm', 'ogv', 'mov'];
const AUDIO_EXTS = ['mp3', 'm4a', 'wav', 'ogg', 'oga', 'opus', 'aac', 'flac'];

export function getFileTypeCategory(ext: string, contentType?: string): FileCategory {
  const imageExts = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp'];
  const type = contentType ?? '';

  if (CODE_EXTS.includes(ext)) return 'code';
  if (TEXT_EXTS.includes(ext)) return 'text';
  if (ext === 'md' || ext === 'markdown') return 'markdown';
  if (ext === 'ipynb') return 'notebook';
  if (VIDEO_EXTS.includes(ext) || type.startsWith('video/')) return 'video';
  if (AUDIO_EXTS.includes(ext) || type.startsWith('audio/')) return 'audio';
  if (imageExts.includes(ext)) return 'image';
  if (ext === 'pdf' || type.includes('pdf')) return 'pdf';
  if (['docx', 'docm'].includes(ext) || type.includes('wordprocessingml')) return 'docx';
  if (['xlsx', 'xlsm', 'xls', 'xlsb', 'csv', 'tsv', 'ods'].includes(ext) || /spreadsheetml|ms-excel|text\/csv/.test(type)) return 'xlsx';
  if (['pptx', 'pptm', 'ppsx'].includes(ext) || type.includes('presentationml')) return 'pptx';
  // Pre-2007 binary formats: no browser-side renderer exists for these.
  if (['doc', 'ppt'].includes(ext) || /msword|ms-powerpoint/.test(type)) return 'legacy-office';
  // A text file with an extension not listed (a README, a .csv's cousins).
  if (type.startsWith('text/plain')) return 'text';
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
    h: 'cpp',
    hpp: 'cpp',
    cs: 'csharp',
    r: 'r',
    kt: 'kotlin',
    swift: 'swift',
    rb: 'ruby',
    sh: 'shell',
    yml: 'yaml',
    yaml: 'yaml',
    ini: 'ini',
    // Monaco has no MATLAB or LaTeX: plain text, with line numbers.
  };
  return langMap[ext] || 'plaintext';
}

export const PREVIEWABLE: FileCategory[] = ['code', 'text', 'markdown', 'notebook', 'video', 'audio', 'image', 'pdf', 'docx', 'xlsx', 'pptx'];
/** Previews the zoom control does nothing for. */
export const UNZOOMED: FileCategory[] = ['video', 'audio'];
