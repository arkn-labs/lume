import { z } from 'zod';

export const calcKind = z.enum(['correction', 'pension', 'rent', 'revision', 'labor', 'consumer', 'tax', 'super-debt', 'divorce', 'rmc', 'pasep', 'inss-refund', 'contribution-ceiling', 'fgts-history', 'progression', 'dosimetry']);
const snapshot = z.record(z.string(), z.unknown()).refine(value => JSON.stringify(value).length <= 120_000, 'Rascunho muito grande. Divida os períodos.');
export const draftInput = z.object({ id: z.uuid().optional(), expectedRevision: z.number().int().nonnegative(), title: z.string().trim().min(3).max(180), kind: calcKind, snapshot });
export const draft = z.object({ id: z.uuid(), title: z.string(), kind: calcKind, revision: z.number().int(), snapshot, updatedAt: z.string() });
export type CalcDraft = z.infer<typeof draft>;
export const draftList = z.object({ items: z.array(draft.omit({ snapshot: true })) });
const path = z.string().max(180).regex(/^[a-zA-Z][a-zA-Z0-9]*(\.(?:[a-zA-Z][a-zA-Z0-9]*|\d{1,3}))*$/).refine(value => !value.split('.').some(part => ['__proto__', 'prototype', 'constructor', 'kind'].includes(part)), 'Campo não permitido.');
export const suggestion = z.object({ path, valueJson: z.string().max(32_000), extractedValueJson: z.string().max(32_000).optional(), reference: z.string().max(180), quote: z.string().min(1).max(2000) });
export const extraction = z.object({ suggestions: z.array(suggestion).max(160), missing: z.array(z.string().max(180)).max(100), notes: z.array(z.string().max(1000)).max(30) });
export const importedDocument = extraction.extend({ id: z.uuid(), kind: calcKind, filename: z.string(), sha256: z.string(), createdAt: z.string() });
export type CalcImport = z.infer<typeof importedDocument>;
export const reviewInput = z.object({ importId: z.uuid(), accepted: z.array(z.object({ candidate: z.number().int().nonnegative(), valueJson: z.string().max(32_000) })).max(160) });
export const provenance = z.object({ reviewId: z.uuid(), importId: z.uuid(), filename: z.string(), sha256: z.string(), reviewedAt: z.string(), fields: z.array(suggestion.extend({ edited: z.boolean(), usedValueJson: z.string().optional(), used: z.boolean().default(true), changedAfterReview: z.boolean().default(false) })) });
export const reviewedImport = z.object({ provenance, suggestions: z.array(suggestion) });
export const documentInput = z.object({ id: z.uuid(), version: z.number().int().positive(), destination: z.enum(['private', 'case']), caseId: z.string().min(1).max(128).optional(), idempotencyKey: z.uuid() }).superRefine((value, ctx) => { if (value.destination === 'case' && !value.caseId) ctx.addIssue({ code: 'custom', path: ['caseId'], message: 'Selecione explicitamente o caso de destino.' }); });
export const linkedDocument = z.object({ id: z.string(), version: z.number().int(), kind: z.enum(['artifact', 'case-page']), caseId: z.string().optional(), href: z.string(), calculationId: z.uuid(), calculationVersion: z.number().int() });
export function schemaAtPath(schema: z.core.JSONSchema.JSONSchema, path: string): z.core.JSONSchema.JSONSchema | undefined {
  let current = schema;
  for (const part of path.split('.')) {
    const variants = current.oneOf ?? current.anyOf;
    if (variants) current = variants.find(variant => variant.properties?.[part]) ?? variants[0];
    const next = /^\d+$/.test(part) ? current.items : current.properties?.[part];
    if (typeof next !== 'object' || Array.isArray(next)) return undefined;
    current = next;
  }
  return current;
}

export function applySuggestions(current: unknown, fields: Pick<z.infer<typeof suggestion>, 'path' | 'valueJson'>[]): unknown {
  const root: unknown = JSON.parse(JSON.stringify(current ?? {}));
  for (const field of fields) {
    const parts = path.parse(field.path).split('.');
    let target = root;
    for (let i = 0; i < parts.length; i++) {
      if (!target || typeof target !== 'object') throw new Error(`Confira o campo ${field.path}.`);
      const key = parts[i];
      if (Array.isArray(target) && (!/^\d+$/.test(key) || Number(key) > target.length || Number(key) >= 600)) throw new Error(`Confira a ordem dos itens em ${field.path}. Preencha os anteriores antes de aplicar este campo.`);
      if (i === parts.length - 1) Object.assign(target, { [key]: JSON.parse(field.valueJson) as unknown });
      else {
        const record = target as Record<string, unknown>;
        record[key] ??= /^\d+$/.test(parts[i + 1]) ? [] : {};
        target = record[key];
      }
    }
  }
  return root;
}
