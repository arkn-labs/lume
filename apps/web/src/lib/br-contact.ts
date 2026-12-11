/**
 * Brazilian CPF, CNPJ and phone numbers, checked by their own rules and kept in one written form:
 * 000.000.000-00, 00.000.000/0000-00 and (81) 99999-1234. Shared by the forms and the servers, so a
 * field says the same thing before and after it is sent.
 */

const digitsOf = (value: string) => value.replace(/\D/g, '');

export function cpfValid(cpf: string) {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  for (const length of [9, 10]) {
    let sum = 0;
    for (let index = 0; index < length; index++) sum += Number(cpf[index]) * (length + 1 - index);
    if ((sum * 10) % 11 % 10 !== Number(cpf[length])) return false;
  }
  return true;
}

export function cnpjValid(cnpj: string) {
  if (!/^\d{14}$/.test(cnpj) || /^(\d)\1{13}$/.test(cnpj)) return false;
  for (const length of [12, 13]) {
    const weights = length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const rest = weights.reduce((total, weight, index) => total + Number(cnpj[index]) * weight, 0) % 11;
    if ((rest < 2 ? 0 : 11 - rest) !== Number(cnpj[length])) return false;
  }
  return true;
}

/** 000.000.000-00 up to 11 digits, 00.000.000/0000-00 beyond; also formats a number being typed. */
export function maskCpfCnpj(raw: string) {
  const value = digitsOf(raw).slice(0, 14);
  if (value.length <= 11) return value.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2');
  return value.replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/\/(\d{4})(\d{1,2})$/, '/$1-$2');
}

/** A field's value as it is stored (`null` when left blank), or what the person has to fix. */
export type CheckedField = { ok: true; value: string | null } | { ok: false; message: string };

export const documentMessages = {
  shape: 'Digite os 11 números do CPF ou os 14 do CNPJ.',
  cpf: 'CPF inválido. Confira os números.',
  cnpj: 'CNPJ inválido. Confira os números.',
} as const;
export const phoneMessage = 'Telefone inválido. Digite o DDD e o número, como (81) 99999-1234.';

/** A CPF or CNPJ typed with or without its punctuation; blank means no document. */
export function checkCpfCnpj(raw: string | null | undefined): CheckedField {
  const value = (raw ?? '').trim();
  if (!value) return { ok: true, value: null };
  const number = digitsOf(value);
  if (!/^[\d\s./-]+$/.test(value)) return { ok: false, message: documentMessages.shape };
  if (number.length === 11) return cpfValid(number) ? { ok: true, value: maskCpfCnpj(number) } : { ok: false, message: documentMessages.cpf };
  if (number.length === 14) return cnpjValid(number) ? { ok: true, value: maskCpfCnpj(number) } : { ok: false, message: documentMessages.cnpj };
  return { ok: false, message: documentMessages.shape };
}

/**
 * A Brazilian phone with its area code: 10 digits for a landline (starting 2 to 5 after the DDD) or
 * 11 for a mobile (starting 9), optionally after +55. Blank means no phone.
 */
export function checkPhone(raw: string | null | undefined): CheckedField {
  const value = (raw ?? '').trim();
  if (!value) return { ok: true, value: null };
  if (!/^\+?[\d\s().-]+$/.test(value)) return { ok: false, message: phoneMessage };
  let number = digitsOf(value);
  if (value.startsWith('+')) {
    if (!number.startsWith('55')) return { ok: false, message: phoneMessage };
    number = number.slice(2);
  } else if ((number.length === 12 || number.length === 13) && number.startsWith('55')) number = number.slice(2);
  const mobile = number.length === 11 && number[2] === '9';
  const landline = number.length === 10 && /[2-5]/.test(number[2] ?? '');
  if (!/^[1-9]{2}/.test(number) || !(mobile || landline)) return { ok: false, message: phoneMessage };
  return { ok: true, value: mobile ? `(${number.slice(0, 2)}) ${number.slice(2, 7)}-${number.slice(7)}` : `(${number.slice(0, 2)}) ${number.slice(2, 6)}-${number.slice(6)}` };
}
