/** What a file's thumbnail draws, as the web's FileKind: the type's seal for a PDF, a text, a sheet or an image. */
export type FileKind = 'pdf' | 'doc' | 'sheet' | 'image' | 'file';

const EXTENSIONS: Record<string, FileKind> = {
  pdf: 'pdf', doc: 'doc', docx: 'doc', odt: 'doc', rtf: 'doc', txt: 'doc', md: 'doc',
  xls: 'sheet', xlsx: 'sheet', ods: 'sheet', csv: 'sheet',
  png: 'image', jpg: 'image', jpeg: 'image', webp: 'image', gif: 'image', heic: 'image',
};

/** The web's driveItemKind for a file: the name's extension first, then the media type when the name says nothing. */
export function fileKind(name: string, mediaType?: string | null): FileKind {
  const extension = /\.([a-z0-9]+)$/i.exec(name.trim())?.[1]?.toLowerCase() ?? '';
  const byName = EXTENSIONS[extension] ?? 'file';
  if (byName !== 'file' || !mediaType) return byName;
  if (mediaType === 'application/pdf') return 'pdf';
  if (mediaType.startsWith('image/')) return 'image';
  if (mediaType.includes('spreadsheet') || mediaType === 'text/csv') return 'sheet';
  if (mediaType.includes('wordprocessing') || mediaType === 'text/plain') return 'doc';
  return 'file';
}
