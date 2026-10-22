import { z } from 'zod';
import { READ_REQUEST_HEADER } from '@/lib/query/write-requests';

// Operations that answer without saving: they never mark the workspace cache stale.
const reads = new Set(['list', 'get', 'preview']);
const journeyReads = new Set(['draft-list', 'draft-get']);
const readsOnly = (operation: string, input: unknown) => reads.has(operation)
  || operation === 'journey' && journeyReads.has(String((input as { operation?: unknown } | null)?.operation));

export class CalcFieldError extends Error {
  constructor(message: string, readonly fields: Record<string, string>) { super(message); }
}
export async function calcCall<T>(operation: string, input: unknown, schema: z.ZodType<T>, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/calc/${operation}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(readsOnly(operation, input) ? { [READ_REQUEST_HEADER]: '1' } : {}) }, body: JSON.stringify(input), signal });
  let body: unknown;
  try { body = await response.json(); }
  catch (error) {
    if (!response.ok) throw new CalcFieldError('Não foi possível concluir o cálculo.', {});
    throw error;
  }
  if (!response.ok) {
    const error = z.object({ error: z.string(), fields: z.record(z.string(), z.string()).default({}) }).safeParse(body);
    throw new CalcFieldError(error.success ? error.data.error : 'Não foi possível concluir o cálculo.', error.success ? error.data.fields : {});
  }
  return schema.parse(body);
}
