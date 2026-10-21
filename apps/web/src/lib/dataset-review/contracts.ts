import { z } from 'zod';

export const datasetTasks = ['GERAR', 'REVISAR', 'RESUMIR'] as const;
export const verdictValues = ['approved', 'approved_with_corrections', 'rejected'] as const;
export const verdictLabels: Record<(typeof verdictValues)[number], string> = {
  approved: 'Aprovado',
  approved_with_corrections: 'Aprovado com correções',
  rejected: 'Reprovado',
};
export const thinkValues = ['adequate', 'inadequate', 'not_applicable'] as const;
export const confidenceValues = ['high', 'medium', 'low'] as const;

export const issueTagValues = [
  'invented_fact',
  'invented_law',
  'missing_element',
  'procedure_error',
  'language_error',
  'tone',
  'bad_think',
  'structure',
  'other',
] as const;
export const issueTagLabels: Record<(typeof issueTagValues)[number], string> = {
  invented_fact: 'Inventou fato',
  invented_law: 'Inventou norma ou jurisprudência',
  missing_element: 'Faltou pedido ou elemento obrigatório',
  procedure_error: 'Erro processual',
  language_error: 'Erro de português ou formalidade',
  tone: 'Tom ou registro inadequado',
  bad_think: 'Think inadequado',
  structure: 'Estrutura desorganizada',
  other: 'Outro',
};

const score = z.number().int().min(1).max(5);
export const scoresSchema = z.object({
  legal: score,
  fidelity: score,
  structure: score,
  writing: score,
  usefulness: score,
}).strict();
export type ReviewScores = z.infer<typeof scoresSchema>;

export const scoreFields = [
  { key: 'legal', label: 'Correção jurídica' },
  { key: 'fidelity', label: 'Fidelidade aos fatos (sem invenção)' },
  { key: 'structure', label: 'Estrutura e completude' },
  { key: 'writing', label: 'Qualidade da redação (formalidade e clareza)' },
  { key: 'usefulness', label: 'Utilidade prática no escritório' },
] as const satisfies readonly { key: keyof ReviewScores; label: string }[];

export const exampleSchema = z.object({
  id: z.string().min(1).max(128),
  task: z.enum(datasetTasks),
  area: z.string().min(1).max(200),
  tipoPeca: z.string().min(1).max(200),
  system: z.string().max(20_000),
  user: z.string().max(100_000),
  assistant: z.string().max(200_000),
});
export type DatasetExample = z.infer<typeof exampleSchema>;

export const savedReviewSchema = z.object({
  exampleId: z.string(),
  verdict: z.enum(verdictValues),
  scores: scoresSchema,
  issueTags: z.array(z.enum(issueTagValues)).max(issueTagValues.length),
  thinkRating: z.enum(thinkValues),
  confidence: z.enum(confidenceValues),
  correctedAssistant: z.string().max(200_000),
  comments: z.string().max(10_000),
  version: z.number().int().positive(),
  updatedAt: z.string(),
});
export type SavedReview = z.infer<typeof savedReviewSchema>;

export const reviewerSchema = z.object({
  name: z.string(),
  email: z.string(),
  officeName: z.string(),
});

export const listResponseSchema = z.object({
  reviewer: reviewerSchema,
  examples: z.array(exampleSchema),
  reviews: z.array(savedReviewSchema),
});
export type DatasetReviewList = z.infer<typeof listResponseSchema>;

/** Corpo do POST. Identidade nunca vem daqui: sai da sessao no servidor. */
export const saveReviewSchema = z.object({
  exampleId: z.string().min(1).max(128),
  verdict: z.enum(verdictValues),
  scores: scoresSchema,
  issueTags: z.array(z.enum(issueTagValues)).max(issueTagValues.length).default([]),
  thinkRating: z.enum(thinkValues),
  confidence: z.enum(confidenceValues),
  correctedAssistant: z.string().max(200_000).default(''),
  comments: z.string().trim().max(10_000).default(''),
}).strict();
export type SaveReviewInput = z.infer<typeof saveReviewSchema>;

export const saveResponseSchema = z.object({ saved: z.literal(true), review: savedReviewSchema });
