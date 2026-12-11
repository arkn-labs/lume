/*
 * The e-mails the portal sends to a client, in pt-BR: the invitation, the 6-digit access code
 * (OTP), and short notices that something is waiting in the portal. Pure functions: the sending
 * itself is notify.ts / auth.ts, through the same transport as the other messages of the app.
 * A notice never carries the content of a message, a document or a task, only that there is one.
 */
import { emailFrame } from '../email-frame';

export type PortalNoticeKind = 'message' | 'signature' | 'signature-reminder' | 'signature-deadline' | 'signature-completed'
  | 'task' | 'task-returned' | 'file' | 'charge' | 'proposal' | 'proposal-reply';

export const INVITATION_DAYS = 7;
export const PORTAL_OTP_MINUTES = 10;

/**
 * How a notice names its item in the portal's link (`parsePortalLink` in
 * `components/client-portal/client.ts` reads it): `assinatura:<id>`, `pedido:<id>`, `cobranca:<id>`,
 * `proposta:<id>`, or `mensagens`. A file has no screen of its own, so its link opens the list.
 */
const itemPrefix: Partial<Record<PortalNoticeKind, string>> = {
  signature: 'assinatura', 'signature-reminder': 'assinatura', 'signature-deadline': 'assinatura', 'signature-completed': 'assinatura',
  task: 'pedido', 'task-returned': 'pedido', charge: 'cobranca', proposal: 'proposta', 'proposal-reply': 'proposta',
};
const linkId = /^[A-Za-z0-9-]{1,64}$/;

/** The portal link of a notice: the client's access and, when there is one, the item it is about. */
export function portalDeepLink(origin: string, kind: PortalNoticeKind, link?: { accessId?: string | null; itemId?: string | null }) {
  const url = new URL('/client', origin);
  if (link?.accessId && linkId.test(link.accessId)) url.searchParams.set('acesso', link.accessId);
  const prefix = itemPrefix[kind];
  if (kind === 'message') url.searchParams.set('item', 'mensagens');
  else if (prefix && link?.itemId && linkId.test(link.itemId)) url.searchParams.set('item', `${prefix}:${link.itemId}`);
  return url.toString();
}

/** One line: a name with a line break cannot forge a header or a paragraph. */
const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 120);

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
      `${input.officeName} liberou o seu acesso ao portal do cliente da Justisia, onde você acompanha documentos, assina o que o escritório enviar, conversa com o advogado e vê as pendências.`,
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
  'signature-reminder': { subject: () => 'Lembrete de assinatura no portal do cliente', line: 'O escritório ainda aguarda sua assinatura.' },
  'signature-deadline': { subject: () => 'Seu prazo de assinatura termina em breve', line: 'Abra o documento no portal do cliente para assinar dentro do prazo.' },
  'signature-completed': { subject: () => 'Documento assinado disponível no portal do cliente', line: 'O documento assinado e o certificado de conclusão estão disponíveis para download no portal do cliente.' },
  task: { subject: office => `${office} pediu uma providência`, line: 'O escritório registrou uma pendência para você no portal do cliente.' },
  'task-returned': { subject: office => `${office} devolveu uma pendência`, line: 'Confira o motivo e veja o que precisa ajustar no portal do cliente.' },
  file: { subject: office => `${office} compartilhou um documento`, line: 'Há um novo documento disponível para você no portal do cliente.' },
  charge: { subject: office => `${office} enviou uma cobrança`, line: 'Há uma cobrança disponível para consulta no portal do cliente.' },
  proposal: { subject: office => `${office} enviou uma proposta de honorários`, line: 'Há uma proposta de honorários para você ler no portal do cliente. Lá você pode aceitar, responder com seus pontos ou recusar.' },
  'proposal-reply': { subject: office => `${office} respondeu sobre a proposta de honorários`, line: 'O escritório respondeu sobre a proposta de honorários no portal do cliente.' },
};

export function portalNoticeEmail(raw: { kind: PortalNoticeKind; officeName: string; clientName: string; url: string; deadline?: string }) {
  const input = { ...raw, officeName: oneLine(raw.officeName), clientName: oneLine(raw.clientName) };
  const notice = notices[input.kind];
  return frame({
    subject: notice.subject(input.officeName),
    paragraphs: [`Olá, ${input.clientName}.`, notice.line, ...(input.deadline ? [input.deadline] : []),
      'Abra o portal para conferir. Se precisar entrar novamente, use um código enviado para este e-mail ou sua senha.'],
    action: 'Abrir o portal',
    url: input.url,
    footer: 'Você recebe este aviso porque tem acesso ao portal do cliente deste escritório. Não responda a este e-mail: use a conversa do portal.',
  });
}
