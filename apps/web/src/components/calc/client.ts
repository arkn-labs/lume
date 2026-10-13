import { z } from 'zod';

export class CalcFieldError extends Error {
  constructor(message: string, readonly fields: Record<string, string>) { super(message); }
}
export async function calcCall<T>(operation: string, input: unknown, schema: z.ZodType<T>, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/calc/${operation}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input), signal });
  const body: unknown = await response.json();
  if (!response.ok) {
    const error = z.object({ error: z.string(), fields: z.record(z.string(), z.string()).default({}) }).safeParse(body);
    throw new CalcFieldError(error.success ? error.data.error : 'Não foi possível concluir o cálculo.', error.success ? error.data.fields : {});
  }
  return schema.parse(body);
}
