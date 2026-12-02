import { z } from 'zod';

export const petitionAreas = {
  general: 'Geral', civil: 'Cível', consumer: 'Consumidor', family: 'Família',
  labor: 'Trabalhista', social_security: 'Previdenciário',
} as const;
export const petitionCategories = {
  initial: 'Petição inicial', defense: 'Defesa', appeal: 'Recurso',
  statement: 'Manifestação', request: 'Requerimento',
  contract: 'Contrato', opinion: 'Parecer', notice: 'Notificação',
  email: 'E-mail', other: 'Outro',
} as const;

export const areaSchema = z.enum(['general', 'civil', 'consumer', 'family', 'labor', 'social_security']);
export const categorySchema = z.enum(['initial', 'defense', 'appeal', 'statement', 'request', 'contract', 'opinion', 'notice', 'email', 'other']);
const id = z.string().min(1).max(128);
export const modelRefSchema = z.object({ kind: z.enum(['base', 'own']), id, version: z.number().int().positive() });
export const readModelSchema = modelRefSchema.extend({ version: z.coerce.number().int().positive().optional() });
export type ModelRef = z.infer<typeof modelRefSchema>;
export const modelTextSchema = z.object({
  title: z.string().trim().min(1).max(200), description: z.string().trim().max(1000).default(''),
  area: areaSchema, category: categorySchema, content: z.string().trim().min(1).max(100_000),
});
export type ModelText = z.infer<typeof modelTextSchema>;
export const createModelSchema = z.discriminatedUnion('kind', [
  modelTextSchema.extend({ kind: z.literal('text') }),
  z.object({ kind: z.literal('copy'), source: modelRefSchema }),
]);
export const updateModelSchema = modelTextSchema.extend({ version: z.number().int().positive() });
export const listModelsSchema = z.object({
  query: z.string().trim().max(200).default(''), source: z.enum(['all', 'base', 'own']).default('all'),
  area: areaSchema.optional(), category: categorySchema.optional(),
  cursor: z.string().max(2000).optional(), limit: z.coerce.number().int().min(1).max(50).default(25),
});
export const instantiateModelSchema = z.object({
  model: modelRefSchema, title: z.string().trim().min(1).max(200).optional(), caseId: id.optional(),
  requestKey: z.string().uuid(),
});
export const modelSummarySchema = modelTextSchema.omit({ content: true }).extend(modelRefSchema.shape);
export const modelSchema = modelSummarySchema.extend({ content: modelTextSchema.shape.content });
export type PetitionModel = z.infer<typeof modelSchema>;
export type ModelSummary = z.infer<typeof modelSummarySchema>;
export const modelsListSchema = z.object({ items: z.array(modelSummarySchema), nextCursor: z.string().nullable() });
export type ModelsList = z.infer<typeof modelsListSchema>;
export const modelResultSchema = z.object({ model: modelSchema });
export const instanceResultSchema = z.object({ document: z.object({ kind: z.literal('artifact'), id }), href: z.string() });
export type InstanceResult = z.infer<typeof instanceResultSchema>;
