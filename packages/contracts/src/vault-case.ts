import { z } from 'zod';

/** A case of the Cofre as the API lists it: the web, the app and the Lume's tools read this shape. */
export const caseDto = z.object({
  id: z.string(), name: z.string(), description: z.string().nullable(), createdAt: z.string(), updatedAt: z.string(),
  client: z.object({
    name: z.string().nullable(), document: z.string().nullable(), email: z.string().nullable(),
    phone: z.string().nullable(), notes: z.string().nullable(),
  }),
  documentCount: z.number(),
});
export type VaultCase = z.infer<typeof caseDto>;

/** A file of a case in the Cofre as GET /api/vault/documents lists it; the labels in case-labels read it. */
export type VaultFile = {
  id: string; name: string; caseId: string | null; folderId: string | null; mimeType: string; byteSize: number;
  status: 'queued' | 'processing' | 'ready' | 'failed'; progress: number; errorMessage: string | null; createdAt: string;
};
