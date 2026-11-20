import { z } from 'zod';

export const publicationTriagePatch = z.object({ enabled: z.boolean() }).strict();

// The API exposes only these fields, even if the service later returns internal metadata.
export const publicationTriageResponse = z.object({
  enabled: z.boolean(),
  items: z.array(z.object({
    id: z.string().min(1),
    publicationId: z.string().min(1),
    status: z.enum(['prepared', 'no_action', 'needs_review']),
    summary: z.string(),
    recommendation: z.string(),
    sourceExcerpt: z.string(),
    preparedText: z.string().nullable(),
    createdAt: z.string(),
  })),
});

export type PublicationTriage = z.infer<typeof publicationTriageResponse>;
