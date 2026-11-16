/** Perfil → Acesso: the words and checks for changing the e-mail and the password, on the web and in the app. */

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
export const EMAIL_MAX = 254;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** `emailConfirmation` is true where a new address only counts once the link sent to it is opened. */
export const accessIntro = (emailConfirmation: boolean) =>
  `O e-mail e a senha que você usa para entrar. As duas mudanças pedem a senha atual${emailConfirmation ? ', e um novo e-mail só vale depois de confirmado' : ''}.`;

export type AuthFailure = { status?: number; code?: string } | null | undefined;

/** What Better Auth's answer to /change-email or /change-password means to the person. */
export function accessErrorMessage(error: AuthFailure, fallback: string) {
  if (!error) return fallback;
  if (error.status === 429) return 'Muitas tentativas seguidas. Aguarde um minuto.';
  if (error.code === 'INVALID_PASSWORD') return 'Senha atual incorreta.';
  if (error.code === 'PASSWORD_TOO_SHORT') return `A nova senha precisa ter pelo menos ${PASSWORD_MIN} caracteres.`;
  if (error.code === 'PASSWORD_TOO_LONG') return `A nova senha pode ter até ${PASSWORD_MAX} caracteres.`;
  return fallback;
}

export const normalizedEmail = (value: string) => value.trim().toLowerCase();

/** Why the e-mail form cannot be sent yet, or null. */
export function emailChangeProblem({ newEmail, currentEmail, password }: { newEmail: string; currentEmail: string; password: string }) {
  const next = normalizedEmail(newEmail);
  if (!EMAIL_PATTERN.test(next)) return 'Informe um e-mail válido.';
  if (next === currentEmail.toLowerCase()) return 'Este já é o seu e-mail.';
  if (!password) return 'Informe sua senha atual.';
  return null;
}

/** Why the password form cannot be sent yet, or null. */
export function passwordChangeProblem({ current, next, confirm }: { current: string; next: string; confirm: string }) {
  if (!current) return 'Informe sua senha atual.';
  if (next.length < PASSWORD_MIN) return `A nova senha precisa ter pelo menos ${PASSWORD_MIN} caracteres.`;
  if (next !== confirm) return 'A confirmação não é igual à nova senha.';
  return null;
}

export type EmailChangeOutcome = { state: 'changed' | 'pending' | 'taken'; message: string };

/**
 * Better Auth answers every accepted /change-email alike, so the account's address read afterwards tells what
 * happened. An address of another account is left unchanged: where a link confirms the change, that stays private.
 */
export function emailChangeOutcome({ requested, previous, now, confirmation }: { requested: string; previous: string; now: string; confirmation: boolean }): EmailChangeOutcome {
  if (now.toLowerCase() === requested) return { state: 'changed', message: `Pronto. Agora você entra com ${requested}.` };
  if (!confirmation) return { state: 'taken', message: 'Este e-mail já está em uso por outra conta.' };
  return { state: 'pending', message: `Se ${requested} puder ser usado, enviamos um link para ele. O e-mail muda quando o link for aberto; até lá, continue entrando com ${previous}.` };
}

export const passwordChangedMessage = (revokedOthers: boolean) =>
  revokedOthers ? 'Senha alterada. As outras sessões foram encerradas.' : 'Senha alterada.';
