import { z } from 'zod';

/**
 * Meu Drive: the office's own space. One user per office, so the office's Drive is the lawyer's.
 * A Drive folder only organizes; it never grants or removes anyone's access. Contracts here are
 * shared by the API routes, the service and the Drive screen, so they stay free of server imports.
 */
export const DRIVE_MAX_DEPTH = 8;
export const driveTabs = ['meu-drive', 'casos', 'compartilhados', 'recentes'] as const;
export type DriveTab = typeof driveTabs[number];

const id = z.string().trim().min(1).max(128);
// A custom issue, so apiError shows this pt-BR message instead of the generic one.
const folderName = z.string().trim()
  .refine(value => value.length >= 1 && value.length <= 120, 'Informe um nome de pasta de até 120 caracteres.');

export const driveListQuery = z.object({
  tab: z.enum(driveTabs).default('meu-drive'),
  folderId: id.optional(),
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
export type DriveCaseMeta = { openTasks: number; openDeadlines: number; participants: number; ownerOfficeName?: string };
export type DriveFolderMeta = { folderCount: number; itemCount: number };
export type DriveFolderEntry =
  | { id: string; kind: 'drive-folder'; name: string; updatedAt: string; href: string; meta: DriveFolderMeta }
  | { id: string; kind: 'case'; name: string; updatedAt: string; href: string; meta: DriveCaseMeta };
export type DriveItem = {
  id: string; kind: 'file' | 'lume-document' | 'case-page'; title: string; updatedAt: string; href: string;
  mediaType?: string; pageCount?: number; private?: boolean; released?: boolean;
};
/** `hasMore` is set when `limit` cut the items of this level. */
export type DriveListing = { path: DriveCrumb[]; folders: DriveFolderEntry[]; items: DriveItem[]; hasMore: boolean };

export const driveFolderHref = (folderId: string | null) =>
  folderId ? `/app/drive?folderId=${encodeURIComponent(folderId)}` : '/app/drive';
export const caseHref = (caseId: string) => `/app/vault/cases/${encodeURIComponent(caseId)}`;
export const vaultFileHref = (documentId: string) => `/app/vault/files/${encodeURIComponent(documentId)}`;
export const lumeDocumentHref = (artifactId: string) => `/app/documents/${encodeURIComponent(artifactId)}`;
export const casePageHref = (caseId: string, pageId: string) => `/app/vault/cases/${encodeURIComponent(caseId)}/pages/${encodeURIComponent(pageId)}`;
export const sharedThreadHref = (threadId: string) => `/app/messages?thread=${encodeURIComponent(threadId)}`;

/** Newest first; ties keep a stable order by id so pages do not shuffle between reads. */
export function newestFirst<T extends { updatedAt: string; id: string }>(a: T, b: T) {
  return b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id);
}
