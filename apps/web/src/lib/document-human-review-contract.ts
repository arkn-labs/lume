import { z } from 'zod';

export const reviewIssue = z.union([z.string(), z.object({
  title: z.string().min(1).max(200), reason: z.string().min(1).max(4000), details: z.string().max(12000).optional(),
  quote: z.string().max(500).optional().describe('Trecho exato do documento a que o ponto se refere; o comentário aparece sobre ele.'),
})]);
export type ReviewIssue = z.infer<typeof reviewIssue>;
export const humanDecision = z.enum(['pending', 'in_review', 'confirmed', 'needs_adjustment']);
export const humanReviewInput = z.object({ version: z.number().int().positive(), itemKey: z.string().regex(/^[a-f0-9]{64}$/), decision: humanDecision, note: z.string().max(2000).default(''), revision: z.number().int().nonnegative() });
export const humanReviewItem = z.object({ key: z.string(), label: z.string(), excerpt: z.string(), automaticStatus: z.string(), decision: humanDecision, note: z.string(), revision: z.number().int(), updatedAt: z.string().nullable(), source: z.object({ title: z.string(), url: z.string().nullable() }).nullable().default(null),
  /** The text in the document the comment sits on, when it names one. */
  quote: z.string().nullable().default(null),
  /** Who raised it: a point the Lume registered, a citation the check found wanting, or the person. */
  origin: z.enum(['lume', 'citation', 'person']).default('lume'),
  /** The citation check's verdict when the comment is a citation, which colors the comment and its underline. */
  citationStatus: z.enum(['verified', 'weak', 'contradicted', 'no_source', 'unchecked']).nullable().default(null),
  /** The person's own comment, which they can edit or delete. */
  commentId: z.string().nullable().default(null) });
export const humanReviewResponse = z.object({ version: z.number().int(), items: z.array(humanReviewItem) });
export type HumanReviewItem = z.infer<typeof humanReviewItem>;
