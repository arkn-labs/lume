import { z } from 'zod';

const errorSchema = z.object({ error: z.string() });
export const message = (error: unknown) => error instanceof Error ? error.message : 'Não foi possível concluir. Tente novamente.';

export async function request<T>(url: string, schema: z.ZodType<T>, init?: RequestInit) {
  const response = await fetch(url, { cache: 'no-store', ...init });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = errorSchema.safeParse(body);
    throw new Error(parsed.success ? parsed.data.error : 'Não foi possível concluir. Tente novamente.');
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new Error('Não foi possível carregar os dados. Tente novamente.');
  return parsed.data;
}

/** O foco está num campo, num menu aberto ou numa janela: atalhos de uma letra não valem aí. */
export function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable
    || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
    || Boolean(target.closest('[role="listbox"], [role="menu"], [role="dialog"]'));
}

export const json = (body: unknown): RequestInit => ({
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
