import { Directory, File, Paths } from 'expo-file-system';
import { exportFileName, type ArtifactDto, type ArtifactList, type CaseArtifact, type ArtifactVersion, type ExportFormat, type LumeDocument, type PublicationPreview } from '@k5/contracts/documents/artifacts';
import { DocumentConflictError, type DocumentWrite } from '@k5/contracts/documents/drafts';
import { humanReviewResponse, type HumanReviewItem } from '@k5/contracts/documents/human-review';
import { ApiRequestError, apiJson, sessionEnded, sessionHeaders } from './api';
import { SERVER_URL } from './config';

/** The web's page of Lume documents; the server caps it at 30. */
export const DOCUMENTS_PAGE = 30;

const documentPath = (id: string) => `/api/artifacts/${encodeURIComponent(id)}`;

/** The person's own Lume documents, the most recently changed first, as the web's Início reads them; `query` searches the titles. */
export function listDocuments(query: string, offset = 0) {
  const params = new URLSearchParams({ limit: String(DOCUMENTS_PAGE), offset: String(offset), everywhere: 'true' });
  if (query) params.set('query', query);
  return apiJson<ArtifactList>(`/api/artifacts?${params}`);
}

export const getDocument = async (id: string) => (await apiJson<{ artifact: LumeDocument }>(documentPath(id))).artifact;

/** The name of the Word template the document exports with, as the web's reader names it; null when there is none. */
export const documentTemplateName = async (id: string) =>
  (await apiJson<{ templateName: string | null }>(`${documentPath(id)}/format`)).templateName;

/** Saves the text on screen over the version it was read from; a newer stored version is a conflict, so nothing is overwritten. */
export async function saveDocument(id: string, write: DocumentWrite) {
  try {
    return (await apiJson<{ artifact: ArtifactDto }>(documentPath(id), { method: 'PUT', body: JSON.stringify(write) })).artifact;
  } catch (cause) {
    if (cause instanceof ApiRequestError && cause.status === 409) throw new DocumentConflictError(cause.message);
    throw cause;
  }
}

/** The saved versions, the newest first. */
export const listVersions = async (id: string) => (await apiJson<{ versions: ArtifactVersion[] }>(`${documentPath(id)}/versions`)).versions;

/** Saves an older version's text as a new current version. */
export const restoreVersion = (id: string, version: number) =>
  apiJson<{ artifact: ArtifactDto }>(`${documentPath(id)}/restore`, { method: 'POST', body: JSON.stringify({ version }) });

/** The document's comments: the Lume's review points, the citations the check found wanting, and the person's own. */
export type ReviewComments = { version: number; items: HumanReviewItem[] };
const reviewed = async (request: Promise<unknown>): Promise<ReviewComments> => humanReviewResponse.parse(await request);

export const listComments = (id: string) => reviewed(apiJson(`${documentPath(id)}/human-review`));

/** The person comments on a passage; `quote` is text of the document, so the web marks it in the editor. */
export const addComment = (id: string, quote: string, body: string) =>
  reviewed(apiJson(`${documentPath(id)}/comments`, { method: 'POST', body: JSON.stringify({ quote, body }) }));

export const editComment = (id: string, commentId: string, body: string) =>
  reviewed(apiJson(`${documentPath(id)}/comments/${encodeURIComponent(commentId)}`, { method: 'PATCH', body: JSON.stringify({ body }) }));

export const removeComment = (id: string, commentId: string) =>
  reviewed(apiJson(`${documentPath(id)}/comments/${encodeURIComponent(commentId)}`, { method: 'DELETE' }));

/** Resolves, reopens or answers a comment on the version on screen; a stale revision is refused by the server. */
export const decideComment = (id: string, version: number, item: HumanReviewItem, decision: HumanReviewItem['decision'], note: string) =>
  reviewed(apiJson(`${documentPath(id)}/human-review`, {
    method: 'PATCH', body: JSON.stringify({ version, itemKey: item.key, decision, note, revision: item.revision }),
  }));

/**
 * The document as Word or PDF, for the version on screen, in a cache folder of its own. The server converts the PDF
 * with LibreOffice, which can take longer than the download's 10-second read timeout, so it comes through fetch.
 */
export async function exportDocument(document: Pick<LumeDocument, 'id' | 'title' | 'version'>, format: ExportFormat) {
  let response: Response;
  try {
    response = await fetch(`${SERVER_URL}${documentPath(document.id)}/export?format=${format}&version=${document.version}`, { credentials: 'omit', headers: await sessionHeaders() });
  } catch {
    throw new ApiRequestError(0, 'Não foi possível exportar o documento. Confira a internet e tente novamente.');
  }
  if (response.status === 401) await sessionEnded();
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: string } | null;
    throw new ApiRequestError(response.status, body?.error ?? 'Não foi possível exportar o documento.');
  }
  const folder = new Directory(Paths.cache, `documento-${document.id}-v${document.version}`);
  folder.create({ idempotent: true, intermediates: true });
  const file = new File(folder, exportFileName(document.title, format));
  file.create({ overwrite: true });
  file.write(new Uint8Array(await response.arrayBuffer()));
  return file;
}

/** A folder of a case, as the Cofre lists them. */
export type CaseFolder = { id: string; name: string };

/** The case's folders at the root, or inside `parentId`. */
export async function listFolders(caseId: string, parentId: string | null) {
  const params = new URLSearchParams({ caseId });
  if (parentId) params.set('parentId', parentId);
  return (await apiJson<{ folders: CaseFolder[] }>(`/api/vault/folders?${params}`)).folders;
}

export type PublicationTarget = { caseId: string; folderId: string | null };
const publication = (target: PublicationTarget, body: object) =>
  apiJson(`/api/cases/${encodeURIComponent(target.caseId)}/pages/publication`, { method: 'POST', body: JSON.stringify({ ...body, folderId: target.folderId }) });

/** Registers the copy to review: what goes to the case, where and who will read it. Nothing is shared yet. */
export const reviewPublication = (document: Pick<LumeDocument, 'id' | 'version'>, target: PublicationTarget) =>
  publication(target, { artifactId: document.id, artifactVersion: document.version }) as Promise<PublicationPreview>;

/** Releases the reviewed copy to the case; the private document and its conversation stay the person's. */
export const publish = (document: Pick<LumeDocument, 'id'>, preview: PublicationPreview, target: PublicationTarget) =>
  publication(target, { artifactId: document.id, artifactVersion: preview.artifactVersion, approvalId: preview.approvalId }) as Promise<{ page: { id: string } }>;

/** A copy published to a case, as `GET /api/cases/<caseId>/pages/<pageId>` returns it: everyone on the case reads it. */
export type CasePage = { id: string; caseId: string; title: string; content: string; version: number; updatedAt: string };

export const getCasePage = async (caseId: string, pageId: string) =>
  (await apiJson<{ page: CasePage }>(`/api/cases/${encodeURIComponent(caseId)}/pages/${encodeURIComponent(pageId)}`)).page;

/** The case's Lume documents: the person's private originals, their copies in the Cofre and those published to the case. */
export async function listCaseDocuments(caseId: string) {
  return (await apiJson<{ artifacts: CaseArtifact[] }>(`/api/vault/cases/${encodeURIComponent(caseId)}/artifacts`)).artifacts;
}
