import { z } from 'zod';

/**
 * Meu Drive: the office's own space. One user per office, so the office's Drive is the lawyer's.
 * A Drive folder only organizes; it never grants or removes anyone's access. Contracts here are
 * shared by the API routes, the service and the Drive screen, so they stay free of server imports.
 */
export const DRIVE_MAX_DEPTH = 8;
export const driveTabs = ['meu-drive', 'casos', 'arquivos', 'compartilhados', 'recentes'] as const;
export type DriveTab = typeof driveTabs[number];

const id = z.string().trim().min(1).max(128);
// A custom issue, so apiError shows this pt-BR message instead of the generic one.
const folderName = z.string().trim()
  .refine(value => value.length >= 1 && value.length <= 120, 'Informe um nome de pasta de até 120 caracteres.');

export const driveListQuery = z.object({
  tab: z.enum(driveTabs).default('meu-drive'),
  folderId: id.optional(),
  cursor: z.string().trim()
    .refine(value => value.length >= 1 && value.length <= 2048, 'Cursor de paginação inválido.').optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});
export type DriveListQuery = z.infer<typeof driveListQuery>;

export const driveFolderCreate = z.object({ name: folderName, parentId: id.nullable().default(null) });
export const driveFolderUpdate = z.object({ name: folderName.optional(), parentId: id.nullable().optional() })
  .refine(value => value.name !== undefined || value.parentId !== undefined, { error: 'Informe o novo nome ou o novo lugar da pasta.' });
export const driveItemMove = z.object({
  kind: z.enum(['file', 'lume-document']),
  id,
  /** `null` is the root of Meu Drive. */
  folderId: id.nullable(),
});
export type DriveFolderCreate = z.infer<typeof driveFolderCreate>;
export type DriveFolderUpdate = z.infer<typeof driveFolderUpdate>;
export type DriveItemMove = z.infer<typeof driveItemMove>;

export type DriveCrumb = { id: string; name: string };
export type DriveCaseMeta = { openTasks: number; openDeadlines: number; /** The nearest open deadline the person may see, as a civil date. */ nextDueOn: string | null; participants: number; ownerOfficeName?: string };
export type DriveFolderMeta = { folderCount: number; itemCount: number };
export type DriveFolderEntry =
  | { id: string; kind: 'drive-folder'; name: string; updatedAt: string; href: string; meta: DriveFolderMeta }
  | { id: string; kind: 'case'; name: string; updatedAt: string; href: string; meta: DriveCaseMeta };
export type DriveItem = {
  id: string; kind: 'file' | 'lume-document' | 'case-page'; title: string; updatedAt: string; href: string;
  place: 'library' | 'case'; caseId?: string; caseName?: string; driveFolderId?: string | null;
  mediaType?: string; pageCount?: number; private?: boolean; released?: boolean;
};
/**
 * Folders and cases belong to the first page. `nextCursor` (sent back as `cursor`) continues the items
 * only, in `newestFirst` order; `hasMore` is true exactly when `nextCursor` is set.
 * `place` says where an item lives: the Library or the person's Lume documents (`library`, with
 * `driveFolderId`, `null` at the root) or a case (`case`, with `caseId`, and `caseName` when the
 * person sees that case).
 */
export type DriveListing = { path: DriveCrumb[]; folders: DriveFolderEntry[]; items: DriveItem[]; hasMore: boolean; nextCursor: string | null };

export const driveFolderHref = (folderId: string | null, tab: 'meu-drive' | 'arquivos' = 'meu-drive') => {
  if (tab === 'arquivos') {
    return folderId ? `/app/vault?tab=arquivos&folderId=${encodeURIComponent(folderId)}` : '/app/vault?tab=arquivos';
  }
  return folderId ? `/app/vault?folderId=${encodeURIComponent(folderId)}` : '/app/vault';
};
export const caseHref = (caseId: string) => `/app/vault/cases/${encodeURIComponent(caseId)}`;
export const vaultFileHref = (documentId: string) => `/app/vault/files/${encodeURIComponent(documentId)}`;
export const lumeDocumentHref = (artifactId: string) => `/app/documents/${encodeURIComponent(artifactId)}`;
export const casePageHref = (caseId: string, pageId: string) => `/app/vault/cases/${encodeURIComponent(caseId)}/pages/${encodeURIComponent(pageId)}`;
export const sharedThreadHref = (threadId: string) => `/app/messages?thread=${encodeURIComponent(threadId)}`;

/** The last item of a page: `updatedAt` as the listing shows it (ISO, milliseconds) and its id. */
export type DriveCursor = { updatedAt: string; id: string };

/**
 * An opaque position (base64url of `[updatedAt, id]`), not an authorization scope: every query still
 * filters by the session's office and person, the folder and the tab. Runs in the browser too.
 */
export function encodeDriveCursor(item: DriveCursor): string {
  const bytes = new TextEncoder().encode(JSON.stringify([item.updatedAt, item.id]));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** Only canonical cursors produced by `encodeDriveCursor` are accepted. */
export function decodeDriveCursor(value: string): DriveCursor | null {
  try {
    if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
    const base64 = value.replaceAll('-', '+').replaceAll('_', '/');
    const binary = atob(base64);
    const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!Array.isArray(parsed) || parsed.length !== 2 || parsed.some(part => typeof part !== 'string')) return null;
    const [updatedAt, itemId] = parsed as [string, string];
    if (!itemId || itemId.length > 128 || new Date(updatedAt).toISOString() !== updatedAt) return null;
    const cursor = { updatedAt, id: itemId };
    return encodeDriveCursor(cursor) === value ? cursor : null;
  } catch { return null; }
}

const ordinal = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;

/**
 * Newest first; ties keep a stable order by id so pages do not shuffle between reads. Plain code-unit
 * order on both keys, the same as the service's `ORDER BY ... id COLLATE "C"`, so a merged page and
 * its cursor agree with every SQL source.
 */
export function newestFirst<T extends { updatedAt: string; id: string }>(a: T, b: T) {
  return ordinal(b.updatedAt, a.updatedAt) || ordinal(a.id, b.id);
}
