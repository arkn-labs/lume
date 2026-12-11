/*
 * The signer's fields as the screens hold them: what the server sends (`signerFieldView`), the
 * answer typed or drawn on this device, and the submissions `signerActionInput` accepts
 * (`src/lib/sign/contracts.ts`). Coordinates are fractions of the page (0..1, top-left origin),
 * so a field stays on its spot at any width and under the browser's zoom.
 */

import { cnpjValid, cpfValid, maskCpfCnpj } from '@/lib/br-contact';

export type SignFieldType = 'signature' | 'initials' | 'date' | 'text' | 'number' | 'dropdown' | 'checkbox' | 'radio' | 'name' | 'cpf_cnpj' | 'oab';

export type SignField = {
  id: string; type: SignFieldType; page: number; x: number; y: number; width: number; height: number;
  required: boolean; value: string | null; checked: boolean | null; inputMethod: 'typed' | 'drawn' | null;
};

/** What the person gave a field on this device. A drawn mark keeps its PNG for the request and a preview URL. */
export type FieldAnswer =
  | { kind: 'text'; value: string }
  | { kind: 'checked'; checked: boolean }
  | { kind: 'drawn'; pngBase64: string; preview: string };

export type Submission =
  | { kind: 'text'; fieldId: string; value: string }
  | { kind: 'checked'; fieldId: string; checked: boolean }
  | { kind: 'drawn'; fieldId: string; pngBase64: string };

export type SignerAction =
  | { action: 'sign'; fields?: Submission[]; consent: true; sourceSha256: string }
  | { action: 'decline'; reason: string };

/** The envelope's reply to an action (`recordSignerAction`). */
export type SignActionResult = { id: string; status: string; signerStatus: string };

export const isMark = (type: SignFieldType) => type === 'signature' || type === 'initials';
export const isToggle = (type: SignFieldType) => type === 'checkbox' || type === 'radio';

export const fieldLabel: Record<SignFieldType, string> = {
  signature: 'Assinatura', initials: 'Rubrica', date: 'Data', text: 'Texto', number: 'Número', dropdown: 'Resposta',
  checkbox: 'Marcar', radio: 'Opção', name: 'Nome completo', cpf_cnpj: 'CPF ou CNPJ', oab: 'Número da OAB',
};

/** A field already answered on the server (after a code check, or a submit from another device). */
export function serverAnswered(field: SignField) {
  if (isToggle(field.type)) return field.checked === true;
  return field.value !== null || field.inputMethod === 'drawn';
}

/** A box counts once ticked; the server would take an unticked one, but a required box asks for the tick. */
export function answered(field: SignField, answer: FieldAnswer | undefined) {
  if (answer) return answer.kind === 'checked' ? answer.checked : answer.kind === 'drawn' || answer.value.trim().length > 0;
  return serverAnswered(field);
}

/** Fields in reading order: page, then top to bottom, then left to right. Tab and "Próximo campo" follow it. */
export function readingOrder(fields: SignField[]) {
  return [...fields].sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x || a.id.localeCompare(b.id));
}

/** Only what changed on this device goes up; the server keeps what it already holds. */
export function submissions(fields: SignField[], answers: ReadonlyMap<string, FieldAnswer>): Submission[] {
  const out: Submission[] = [];
  for (const field of fields) {
    const answer = answers.get(field.id);
    if (!answer) continue;
    if (answer.kind === 'checked') out.push({ kind: 'checked', fieldId: field.id, checked: answer.checked });
    else if (answer.kind === 'drawn') out.push({ kind: 'drawn', fieldId: field.id, pngBase64: answer.pngBase64 });
    else if (answer.value.trim()) out.push({ kind: 'text', fieldId: field.id, value: answer.value.trim() });
  }
  return out;
}

/** The server takes a signature only when a `signature` field holds one (`recordSignerAction`). */
export function missingRequired(fields: SignField[], answers: ReadonlyMap<string, FieldAnswer>) {
  return fields.filter(field => (field.required || field.type === 'signature') && !answered(field, answers.get(field.id)));
}

const digits = (value: string) => value.replace(/\D/g, '');
export { maskCpfCnpj };

const UF = new Set(['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO']);

/** "123456/PE", also from "PE 123456" or "123.456 pe"; a supplementary letter ("12345A/SP") stays. */
export function normalizeOab(raw: string) {
  const value = raw.toUpperCase().replace(/[.\s-]/g, '');
  const after = /^(\d{1,6}[A-Z]?)\/?([A-Z]{2})$/.exec(value);
  const before = /^([A-Z]{2})\/?(\d{1,6}[A-Z]?)$/.exec(value);
  const [number, uf] = after ? [after[1], after[2]] : before ? [before[2], before[1]] : [null, null];
  return number && uf && UF.has(uf) ? `${number}/${uf}` : null;
}

export function todayLabel() {
  return new Date().toLocaleDateString('pt-BR');
}

/** A typed value as the field keeps it, or the reason it cannot be used. */
export function checkTyped(type: SignFieldType, raw: string): { ok: true; value: string } | { ok: false; message: string } {
  const value = raw.trim().replace(/\s+/g, ' ');
  if (!value) return { ok: false, message: 'Preencha este campo.' };
  if (value.length > 300) return { ok: false, message: 'Use até 300 caracteres.' };
  switch (type) {
    case 'name':
    case 'signature':
    case 'initials':
      if (type !== 'initials' && value.split(' ').length < 2) return { ok: false, message: 'Digite nome e sobrenome.' };
      return { ok: true, value };
    case 'number':
      // 1234, 1234,56, 1.234,56 or 1234.56
      return /^-?(\d{1,3}(\.\d{3})+|\d{1,15})(,\d{1,6})?$|^-?\d{1,15}\.\d{1,6}$/.test(value) ? { ok: true, value } : { ok: false, message: 'Digite só números, como 1.234,56.' };
    case 'cpf_cnpj': {
      const number = digits(value);
      if (number.length === 11) return cpfValid(number) ? { ok: true, value: maskCpfCnpj(number) } : { ok: false, message: 'CPF inválido. Confira os números.' };
      if (number.length === 14) return cnpjValid(number) ? { ok: true, value: maskCpfCnpj(number) } : { ok: false, message: 'CNPJ inválido. Confira os números.' };
      return { ok: false, message: 'Digite 11 números do CPF ou 14 do CNPJ.' };
    }
    case 'oab': {
      const oab = normalizeOab(value);
      return oab ? { ok: true, value: oab } : { ok: false, message: 'Use o número e a UF, como 123456/PE.' };
    }
    case 'date':
      return /^\d{2}\/\d{2}\/\d{4}$/.test(value) ? { ok: true, value } : { ok: false, message: 'Use o formato dd/mm/aaaa.' };
    default:
      return { ok: true, value };
  }
}

/** `YYYY-MM-DD` from `<input type="date">` as the document shows it, and back. */
export const isoToDay = (iso: string) => { const [y, m, d] = iso.split('-'); return y && m && d ? `${d}/${m}/${y}` : ''; };
export const dayToIso = (day: string) => { const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(day); return match ? `${match[3]}-${match[2]}-${match[1]}` : ''; };
