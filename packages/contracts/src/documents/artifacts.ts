import { z } from 'zod';
import { reviewIssue } from './human-review';

/** What a Lume document is: a draft, a chronology, the person's own document, or a whole HTML page. */
export const artifactKinds = ['draft', 'chronology', 'document', 'page'] as const;
export type ArtifactKind = (typeof artifactKinds)[number];

export const artifactDto = z.object({
  id: z.string(), title: z.string(), content: z.string(), version: z.number(), status: z.string(),
  validationIssues: z.array(reviewIssue),
  /** 'running' while the drafting model writes it (the content is still empty), 'failed' if it could not. */
  drafting: z.enum(['running', 'failed']).nullable().optional(),
  draftingError: z.string().nullable().optional(),
  /** 'page' is a whole HTML document shown in an isolated frame; edit it with k5_artifacts_edit. */
  kind: z.enum(artifactKinds).optional(),
  includeOfficeHeader: z.boolean().optional(),
  includeOfficeTemplate: z.boolean().optional(),
});
export type ArtifactDto = z.infer<typeof artifactDto>;

/** The longest title a document takes. */
export const DOCUMENT_TITLE_MAX = 200;

/**
 * `PUT /api/artifacts/<id>`: the text on screen over `version`, the one it was read from; a newer stored version
 * refuses it with 409. `snapshot` keeps the result in the Versões list, as leaving the editor does; autosaves do not.
 */
export const documentWriteInput = z.object({
  title: z.string().trim().min(1).max(DOCUMENT_TITLE_MAX), content: z.string().min(1).max(2_000_000),
  version: z.number().int().positive(), snapshot: z.boolean().default(true),
});

export const artifactVersionDto = z.object({ version: z.number(), title: z.string(), createdAt: z.string() });
export type ArtifactVersion = z.infer<typeof artifactVersionDto>;

export const artifactSummaryDto = z.object({
  id: z.string(), title: z.string(), version: z.number(), kind: z.enum(artifactKinds),
  updatedAt: z.string(), inThisConversation: z.boolean(),
  relation: z.enum(['open', 'conversation', 'case', 'source', 'recent']).optional()
    .describe('Por que entrou na lista: o documento aberto, um desta conversa, ligado ao caso, derivado das fontes selecionadas, ou só recente.'),
});
export type ArtifactSummary = z.infer<typeof artifactSummaryDto>;

/** A page of `GET /api/artifacts`: the next page starts at `nextOffset`, null when there is none. */
export type ArtifactList = { artifacts: ArtifactSummary[]; nextOffset?: number | null };

/** A source the document cites, as `GET /api/artifacts/<id>` returns it. */
export type ArtifactReference = { id?: string; sourceLabel?: string; label?: string; locator?: string; excerpt?: string };

/** `GET /api/artifacts/<id>`: the document with its sources and the conversation that made it. */
export type LumeDocument = ArtifactDto & { references: ArtifactReference[]; conversationId: string | null };

/** What `POST /api/cases/<caseId>/pages/publication` shows for review before the copy is released to the case. */
export type PublicationPreview = {
  approvalId: string; title: string; content: string; destination: string; audience: string;
  artifactVersion: number; releaseUncertain?: boolean;
};

/**
 * A document of a case, as `GET /api/vault/cases/<id>/artifacts` lists it: the person's private original
 * ('private'), its copy saved in the Cofre ('vault') or the copy published to the case ('case-page').
 */
export type CaseArtifact = {
  id: string; title: string; version: number; updatedAt: string; href: string; place: 'private' | 'vault' | 'case-page';
  conversationId?: string | null; released?: boolean;
};

export const artifactKindLabels: Record<ArtifactKind, string> = { draft: 'Minuta', chronology: 'Cronologia', document: 'Documento', page: 'Página' };

export type ExportFormat = 'pdf' | 'docx';
export const exportMimeTypes: Record<ExportFormat, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

/** The exported file's name: the title without the characters a file name cannot hold. */
export function exportFileName(title: string, format: ExportFormat) {
  return `${title.replace(/[\\/:*?"<>|]/g, '-') || 'documento'}.${format}`;
}
