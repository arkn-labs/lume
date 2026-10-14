import { z } from 'zod';

export const questionVersion = 'lume-usage-evaluation-v1';
const digest = z.string().regex(/^[a-f0-9]{64}$/);
export const sourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('memory'), conversationId: z.uuid(), messageId: z.string().min(1).max(200), changed: z.boolean() }).strict(),
  z.object({ kind: z.literal('chronology'), artifactId: z.uuid(), beforeVersion: z.number().int().positive(), afterVersion: z.number().int().positive(), quoteDigest: digest }).strict(),
  z.object({ kind: z.literal('ranking'), referenceId: z.uuid(), assessmentId: z.uuid() }).strict(),
]);
export type EvaluationSource = z.infer<typeof sourceSchema>;
const reviewBase = { id: z.uuid(), inputDigest: digest, version: z.number().int().nonnegative() };
export const reviewSchema = z.discriminatedUnion('kind', [
  z.object({ ...reviewBase, kind: z.literal('memory'), label: z.enum(['remember', 'temporary', 'skip']) }).strict(),
  z.object({ ...reviewBase, kind: z.literal('chronology'), label: z.enum(['confirmed', 'skip']) }).strict(),
  z.object({ ...reviewBase, kind: z.literal('ranking'), label: z.enum(['relevant', 'irrelevant', 'skip']) }).strict(),
]);
export type ExampleReview = z.infer<typeof reviewSchema>;
const exampleBase = { id: z.uuid(), title: z.string(), createdAt: z.string(), inputDigest: digest, questionVersion: z.string(),
  requestedModel: z.string().nullable(), split: z.enum(['development', 'validation']),
  review: z.discriminatedUnion('kind', [z.object({ kind: z.literal('pending'), version: z.number().int() }),
    z.object({ kind: z.literal('reviewed'), version: z.number().int(), label: z.enum(['remember', 'temporary', 'confirmed', 'relevant', 'irrelevant', 'skip']), reviewedAt: z.string() })]),
};
export const usageExampleSchema = z.discriminatedUnion('kind', [
  z.object({ ...exampleBase, kind: z.literal('memory'), input: z.object({ message: z.string() }), observed: z.object({ memoryChanged: z.boolean() }) }),
  z.object({ ...exampleBase, kind: z.literal('chronology'), input: z.object({ event: z.string(), quote: z.string(), sourceLabel: z.string() }), observed: z.object({ before: z.string().nullable(), after: z.string().nullable() }) }),
  z.object({ ...exampleBase, kind: z.literal('ranking'), input: z.object({ facts: z.string(), excerpt: z.string(), question: z.string() }), observed: z.object({ selected: z.literal(true) }) }),
]);
export type UsageExample = z.infer<typeof usageExampleSchema>;
export const examplesResponse = z.object({ examples: z.array(usageExampleSchema) });
export const kindLabels = { memory: 'Memória', chronology: 'Datas', ranking: 'Pesquisa' } satisfies Record<UsageExample['kind'], string>;
export const reviewChoices = {
  memory: [{ value: 'remember', label: 'Preferência duradoura' }, { value: 'temporary', label: 'Só para este pedido' }],
  chronology: [{ value: 'confirmed', label: 'Confirmar correção' }],
  ranking: [{ value: 'relevant', label: 'Ajuda a responder' }, { value: 'irrelevant', label: 'Não responde' }],
} satisfies Record<UsageExample['kind'], { value: ExampleReview['label']; label: string }[]>;
