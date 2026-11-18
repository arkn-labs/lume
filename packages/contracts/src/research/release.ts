import { z } from 'zod';

/** GET /api/research/release: whether the server offers Pesquisa, the same switch that shows or hides it on the web. */
export const researchReleaseSchema = z.object({ released: z.boolean() });
export type ResearchRelease = z.infer<typeof researchReleaseSchema>;
