/*
 * The e-mails the portal sends to a client, in pt-BR: the invitation (a link to choose a password,
 * never a password) and short notices that something is waiting in the portal. Pure functions: the
 * sending itself is notify.ts, through the same transport as the other messages of the app.
 * A notice never carries the content of a message, a document or a task, only that there is one.
 */
const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export type PortalNoticeKind = 'message' | 'signature' | 'task';
export const INVITATION_DAYS = 7;
/** One line: a name with a line break cannot forge a header or a paragraph. */
const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 120);

function frame(input: { subject: string; paragraphs: string[]; action: string; url: string; footer: string }) {
  const url = escapeHtml(input.url);
  const origin = escapeHtml(new URL(input.url).origin);
  return {
    subject: input.subject,
    text: `Lume\n\n${input.paragraphs.join('\n\n')}\n\n${input.action}:\n${input.url}\n\n${input.footer}\n\n${new URL(input.url).origin}`,
    html: `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(input.subject)}</title></head>
<body style="margin:0;background:#FDFDFB;color:#1C1B19;font-family:Arial,sans-serif">
<table role="presentation" style="width:100%;border-collapse:collapse"><tr><td style="padding:32px 16px">
<table role="presentation" style="width:100%;max-width:520px;margin:0 auto;border-collapse:collapse;background:#FFFFFF;border:1px solid #EBEAE7;border-top:3px solid #1764D2"><tr><td style="padding:32px">
<p style="margin:0 0 24px;font-size:28px;font-weight:bold">Lume</p>
<h1 style="margin:0 0 20px;font-size:22px;line-height:1.3">${escapeHtml(input.subject)}</h1>
${input.paragraphs.map(paragraph => `<p style="line-height:1.6">${escapeHtml(paragraph)}</p>`).join('\n')}
<p style="margin:28px 0"><a href="${url}" style="display:inline-block;padding:14px 22px;background:#1C1B19;color:#FAFAF8;text-decoration:none;border-radius:6px;font-weight:bold">${escapeHtml(input.action)}</a></p>
<p style="font-size:13px;line-height:1.6;color:#6D6C6A">Se o botão não abrir, copie o endereço abaixo para o navegador:<br><a href="${url}" style="color:#1C1B19;word-break:break-all">${url}</a></p>
<hr style="border:0;border-top:1px solid #EBEAE7;margin:24px 0">
<p style="font-size:13px;line-height:1.6;color:#6D6C6A">${escapeHtml(input.footer)}</p>
<p style="font-size:13px"><a href="${origin}" style="color:#1C1B19">${origin}</a></p>
</td></tr></table></td></tr></table>
</body></html>`,
  };
}

/** The first access: the person opens the link and chooses their own password. */
export function portalInviteEmail(raw: { officeName: string; clientName: string; url: string; days?: number }) {
  const input = { ...raw, officeName: oneLine(raw.officeName), clientName: oneLine(raw.clientName) };
  const days = input.days ?? INVITATION_DAYS;
  return frame({
    subject: `${input.officeName} convidou você para o portal do cliente`,
    paragraphs: [
      `Olá, ${input.clientName}.`,
      `${input.officeName} liberou o seu acesso ao portal do cliente do Lume, onde você acompanha documentos, assina o que o escritório enviar, conversa com o advogado e vê as pendências.`,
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
