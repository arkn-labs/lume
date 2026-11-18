import { z } from 'zod';

/** How the office uses the decision model for one purpose: off, watching only, or deciding. */
export const decisionMode = z.enum(['off', 'shadow', 'enabled']);
export type DecisionMode = z.infer<typeof decisionMode>;

const probability = z.number().min(0).max(1);
/** One answer of the decision model: a choice, a score, or "none of these". */
export const decisionAnswer = z.discriminatedUnion('type', [
  z.object({ type: z.literal('choice'), choice: z.string(), confidence: probability, probabilities: z.record(z.string(), probability) }),
  z.object({ type: z.literal('score'), score: z.number(), confidence: probability, probabilities: z.record(z.string(), probability), legend: z.record(z.string(), z.unknown()).optional() }),
  z.object({ type: z.literal('noul'), noul: probability }),
]);
export type DecisionAnswer = z.infer<typeof decisionAnswer>;
