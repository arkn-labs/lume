/*
 * The e-mails the portal sends to a client, in pt-BR: the invitation (a link to choose a password,
 * never a password) and short notices that something is waiting in the portal. Pure functions: the
 * sending itself is notify.ts, through the same transport as the other messages of the app.
 * A notice never carries the content of a message, a document or a task, only that there is one.
 */
import { emailFrame } from '../email-frame';

export type PortalNoticeKind = 'message' | 'signature' | 'task';
export const INVITATION_DAYS = 7;
/** One line: a name with a line break cannot forge a header or a paragraph. */
const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 120);

function frame(input: { subject: string; paragraphs: string[]; action: string; url: string; footer: string }) {
  return emailFrame({ subject: input.subject, paragraphs: input.paragraphs, action: { label: input.action, url: input.url }, footer: input.footer, origin: new URL(input.url).origin });
}

/** The first access: the person opens the link and chooses their own password. */
export function portalInviteEmail(raw: { officeName: string; clientName: string; url: string; days?: number }) {
  const input = { ...raw, officeName: oneLine(raw.officeName), clientName: oneLine(raw.clientName) };
  const days = input.days ?? INVITATION_DAYS;
  return frame({
    subject: `${input.officeName} convidou você para o portal do cliente`,
    paragraphs: [
      `Olá, ${input.clientName}.`,
      `${input.officeName} liberou o seu acesso ao portal do cliente do Tensor Jud, onde você acompanha documentos, assina o que o escritório enviar, conversa com o advogado e vê as pendências.`,
      'Abra o link para escolher a sua senha e entrar. Você mesmo define a senha; nenhuma senha é enviada por e-mail.',
    ],
    action: 'Criar minha senha e entrar',
    url: input.url,
    footer: `O link vale por ${days} dias e só funciona uma vez. Se você não esperava este convite, ignore esta mensagem.`,
  });
}

const notices: Record<PortalNoticeKind, { subject: (office: string) => string; line: string }> = {
  message: { subject: office => `Nova mensagem de ${office}`, line: 'O escritório enviou uma mensagem para você no portal do cliente.' },
  signature: { subject: office => `${office} enviou um documento para assinar`, line: 'Há um documento esperando a sua assinatura no portal do cliente.' },
  task: { subject: office => `${office} pediu uma providência`, line: 'O escritório registrou uma pendência para você no portal do cliente.' },
};

export function portalNoticeEmail(raw: { kind: PortalNoticeKind; officeName: string; clientName: string; url: string }) {
  const input = { ...raw, officeName: oneLine(raw.officeName), clientName: oneLine(raw.clientName) };
  const notice = notices[input.kind];
  return frame({
    subject: notice.subject(input.officeName),
    paragraphs: [`Olá, ${input.clientName}.`, notice.line, 'Entre no portal com o seu e-mail e a sua senha para ver.'],
    action: 'Abrir o portal',
    url: input.url,
    footer: 'Você recebe este aviso porque tem acesso ao portal do cliente deste escritório. Não responda a este e-mail: use a conversa do portal.',
  });
}
