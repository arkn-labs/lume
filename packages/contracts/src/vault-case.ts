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

/** The client's details a case may keep, all optional: the web's form, the app's and the Lume's tools write them. */
export const caseClientInput = z.object({
  name: z.string().trim().max(180).nullish(),
  document: z.string().trim().max(40).nullish(),
  email: z.string().trim().max(200).nullish(),
  phone: z.string().trim().max(40).nullish(),
  notes: z.string().trim().max(4000).nullish(),
});

/** A case's name has at least this many letters, on the web, in the app and for the Lume. */
export const CASE_NAME_MIN = 2;
export const CASE_NAME_MAX = 180;

/** A file of a case in the Cofre as GET /api/vault/documents lists it; the labels in case-labels read it. */
export type VaultFile = {
  id: string; name: string; caseId: string | null; folderId: string | null; mimeType: string; byteSize: number;
  status: 'queued' | 'processing' | 'ready' | 'failed'; progress: number; errorMessage: string | null; createdAt: string;
};
