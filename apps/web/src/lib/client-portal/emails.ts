/*
 * The e-mails the portal sends to a client, in pt-BR: the invitation, the 6-digit access code
 * (OTP), and short notices that something is waiting in the portal. Pure functions: the sending
 * itself is notify.ts / auth.ts, through the same transport as the other messages of the app.
 * A notice never carries the content of a message, a document or a task, only that there is one.
 */
import { emailFrame } from '../email-frame';

export type PortalNoticeKind = 'message' | 'signature' | 'task' | 'file' | 'charge';
export type PortalSection = 'messages' | 'signatures' | 'tasks' | 'files' | 'charges';

export const INVITATION_DAYS = 7;
export const PORTAL_OTP_MINUTES = 10;

export const noticeSection: Record<PortalNoticeKind, PortalSection> = {
  message: 'messages',
  signature: 'signatures',
  task: 'tasks',
  file: 'files',
  charge: 'charges',
};

/** One line: a name with a line break cannot forge a header or a paragraph. */
const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 120);

/** Deep link into a specific section (and optional item) of the client portal. */
export function portalDeepLink(origin: string, section: PortalSection, itemId?: string | null) {
  const url = new URL('/client', origin);
  url.searchParams.set('section', section);
  if (itemId && /^[A-Za-z0-9_-]{1,128}$/.test(itemId)) url.searchParams.set('item', itemId);
  return url.toString();
}

function frame(input: { subject: string; paragraphs: string[]; action: string; url: string; footer: string }) {
  return emailFrame({ subject: input.subject, paragraphs: input.paragraphs, action: { label: input.action, url: input.url }, footer: input.footer, origin: new URL(input.url).origin });
}

/** The first access: the person opens the link and enters right away (password is optional). */
export function portalInviteEmail(raw: { officeName: string; clientName: string; url: string; days?: number }) {
  const input = { ...raw, officeName: oneLine(raw.officeName), clientName: oneLine(raw.clientName) };
  const days = input.days ?? INVITATION_DAYS;
  return frame({
    subject: `${input.officeName} convidou você para o portal do cliente`,
    paragraphs: [
      `Olá, ${input.clientName}.`,
      `${input.officeName} liberou o seu acesso ao portal do cliente da Signum, onde você acompanha documentos, assina o que o escritório enviar, conversa com o advogado e vê as pendências.`,
      'Abra o link para ativar o seu acesso e entrar. Nas próximas vezes, você pode entrar com um código enviado para este e-mail ou definir uma senha se preferir.',
    ],
    action: 'Acessar o portal',
    url: input.url,
    footer: `O link vale por ${days} dias e só funciona uma vez. Se você não esperava este convite, ignore esta mensagem.`,
  });
}

/** A 6-digit single-use sign-in code for the client portal. */
export function portalOtpEmail(raw: { otp: string; origin: string; minutes?: number }) {
  const safe = raw.otp.replace(/[^0-9A-Za-z]/g, '');
  const spaced = safe.length === 6 ? `${safe.slice(0, 3)} ${safe.slice(3)}` : safe;
  const minutes = raw.minutes ?? PORTAL_OTP_MINUTES;
  const origin = new URL(raw.origin).origin;
  return emailFrame({
    subject: `${safe} é seu código para entrar no portal do cliente`,
    paragraphs: [
      'Use o código abaixo para entrar no portal do cliente:',
    ],
    code: spaced,
    after: [
      `Este código vale por ${minutes} minutos e só pode ser usado uma vez.`,
    ],
    footer: 'Se você não pediu este código, ignore este e-mail — ninguém entra sem ele.',
    origin,
  });
}

const notices: Record<PortalNoticeKind, { subject: (office: string) => string; line: string }> = {
  message: { subject: office => `Nova mensagem de ${office}`, line: 'O escritório enviou uma mensagem para você no portal do cliente.' },
  signature: { subject: office => `${office} enviou um documento para assinar`, line: 'Há um documento esperando a sua assinatura no portal do cliente.' },
  task: { subject: office => `${office} pediu uma providência`, line: 'O escritório registrou uma pendência para você no portal do cliente.' },
  file: { subject: office => `${office} compartilhou um documento`, line: 'Há um novo documento disponível para você no portal do cliente.' },
  charge: { subject: office => `${office} enviou uma cobrança`, line: 'Há uma cobrança disponível para consulta no portal do cliente.' },
};

export function portalNoticeEmail(raw: { kind: PortalNoticeKind; officeName: string; clientName: string; url: string }) {
  const input = { ...raw, officeName: oneLine(raw.officeName), clientName: oneLine(raw.clientName) };
  const notice = notices[input.kind];
  return frame({
    subject: notice.subject(input.officeName),
    paragraphs: [`Olá, ${input.clientName}.`, notice.line, 'Abra o portal para conferir. Se precisar entrar novamente, use um código enviado para este e-mail ou sua senha.'],
    action: 'Abrir o portal',
    url: input.url,
    footer: 'Você recebe este aviso porque tem acesso ao portal do cliente deste escritório. Não responda a este e-mail: use a conversa do portal.',
  });
}
