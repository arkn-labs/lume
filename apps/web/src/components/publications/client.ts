'use client';

import { z } from 'zod';

const failure = z.object({ error: z.string() });

export async function publicationCall<T>(path: string, schema: z.ZodType<T>, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api/judicial/${path}`, { ...options, cache: 'no-store' });
  const value: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = failure.safeParse(value);
    throw new Error(parsed.success ? parsed.data.error : 'Não foi possível consultar as publicações. Tente novamente.');
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new Error('Não foi possível interpretar os resultados. Atualize a página ou tente novamente.');
  return parsed.data;
}

export const jsonRequest = (method: 'POST' | 'PATCH', value: unknown): RequestInit => ({
  method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(value),
});
