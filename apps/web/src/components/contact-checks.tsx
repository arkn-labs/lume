'use client';

import { useState } from 'react';
import { checkCpfCnpj, checkPhone, type CheckedField } from '@/lib/br-contact';

export type ContactKey = 'phone' | 'document';
const checks: Record<ContactKey, (raw: string) => CheckedField> = { phone: checkPhone, document: checkCpfCnpj };

/** What is wrong with a typed phone or CPF/CNPJ; a value saved before the checks existed passes until it changes. */
export function contactProblem(key: ContactKey, value: string, kept?: string | null) {
  if (value.trim() === (kept ?? '')) return undefined;
  const result = checks[key](value);
  return result.ok ? undefined : result.message;
}

/**
 * The phone and CPF/CNPJ fields of a form, against the values it opened with: checked when a field is
 * left and before sending, the message under the field, and a valid value rewritten in its usual form.
 * The server runs the same checks (`lib/br-contact.ts`).
 */
export function useContactChecks(kept: Partial<Record<ContactKey, string | null>>) {
  const [problems, setProblems] = useState<Partial<Record<ContactKey, string>>>({});
  /** The field was left: shows its message and returns the value to keep in it. */
  function leave(key: ContactKey, value: string) {
    const problem = contactProblem(key, value, kept[key]);
    setProblems(current => ({ ...current, [key]: problem }));
    const result = checks[key](value);
    return !problem && result.ok && result.value ? result.value : value;
  }
  function clear(key: ContactKey) {
    if (problems[key]) setProblems(current => ({ ...current, [key]: undefined }));
  }
  /** Before sending: every field's message, and the first field to fix, in the order given. */
  function verify(values: Partial<Record<ContactKey, string>>) {
    const found = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, contactProblem(key as ContactKey, value ?? '', kept[key as ContactKey])])) as Partial<Record<ContactKey, string>>;
    setProblems(found);
    return (Object.keys(values) as ContactKey[]).find(key => found[key]);
  }
  const describe = (key: ContactKey, id: string) => ({ 'aria-invalid': problems[key] ? true : undefined, 'aria-describedby': problems[key] ? `${id}-problem` : undefined });
  return { problems, leave, clear, verify, describe };
}

export function ContactProblem({ id, message }: { id: string; message?: string }) {
  return message ? <p id={`${id}-problem`} className="text-xs text-destructive">{message}</p> : null;
}
