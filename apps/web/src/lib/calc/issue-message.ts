import type { z } from 'zod';

type Issue = z.core.$ZodIssue;

/** What a schema refusal says to the person filling the form. Rules written by hand already speak pt-BR. */
export function issueMessage(issue: Issue): string {
  // A sentence written for the rule (rates, dates, the cross-field checks) is already the answer.
  if (issue.code === 'custom' || !/^(Invalid|Too (small|big)|Unrecognized)/.test(issue.message)) return issue.message;
  const money = /Cents$/.test(String(issue.path.at(-1) ?? ''));
  if (issue.code === 'invalid_type') return money ? 'Use um valor no formato 1.000,00.' : 'Preencha este campo.';
  if (issue.code === 'too_small') {
    if (issue.origin === 'string') return Number(issue.minimum) <= 1 ? 'Preencha este campo.' : `Escreva pelo menos ${issue.minimum} caracteres.`;
    if (issue.origin === 'array' || issue.origin === 'set') return `Informe pelo menos ${issue.minimum} ${Number(issue.minimum) === 1 ? 'item' : 'itens'}.`;
    if (money) return issue.inclusive ? `Use um valor de pelo menos ${brl(issue.minimum)}.` : `Use um valor maior que ${brl(issue.minimum)}.`;
    return issue.inclusive ? `Use um número de pelo menos ${issue.minimum}.` : `Use um número maior que ${issue.minimum}.`;
  }
  if (issue.code === 'too_big') {
    if (issue.origin === 'string') return `Escreva até ${issue.maximum} caracteres.`;
    if (issue.origin === 'array' || issue.origin === 'set') return `Informe até ${issue.maximum} itens.`;
    if (money) return `Use um valor de até ${brl(issue.maximum)}.`;
    return `Use um número de até ${issue.maximum}.`;
  }
  if (issue.code === 'invalid_format') return issue.format === 'date' ? 'Informe uma data válida.'
    : issue.format === 'url' ? 'Informe um endereço completo, com https://.' : 'Confira o formato deste campo.';
  if (issue.code === 'invalid_value') return 'Escolha uma das opções.';
  return 'Confira este campo.';
}

const brl = (cents: number | bigint) => `R$ ${(Number(cents) / 100).toFixed(2).replace('.', ',')}`;

/** Field messages by dotted path, plus the sentences of the rules that belong to no single field. */
export function issueFields(issues: Issue[], strip: RegExp | null = null) {
  const fields: Record<string, string> = {};
  const general: string[] = [];
  for (const issue of issues) {
    const path = strip ? issue.path.join('.').replace(strip, '') : issue.path.join('.');
    const message = issueMessage(issue);
    if (!path) { if (!general.includes(message)) general.push(message); }
    else fields[path] ??= message;
  }
  return { fields, general: general.join(' ') };
}

/** The banner over the form's buttons: the general rules when there are any, else where to look. */
export function issueSummary(general: string, fields: Record<string, string>) {
  const count = Object.keys(fields).length;
  const where = count === 1 ? 'Confira o campo marcado em vermelho.' : count > 1 ? `Confira os ${count} campos marcados em vermelho.` : '';
  return [general, where].filter(Boolean).join(' ') || 'Confira os campos indicados.';
}
