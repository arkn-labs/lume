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
