/*
 * The one frame of the Lume's e-mails, in the landing's language: white paper, the ink logo beside
 * "Lume", the day sky as the only accent (a band over the card), ink text and a fully rounded ink
 * button, in Geist where the reader has it and a system sans otherwise. Pure: it returns the subject,
 * the plain text and the HTML, and the senders pass them to their own transport.
 */
export const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const INK = '#121A26';
const MUTED = '#5D6979';
const LINE = '#DCE1E7';
const PAPER = '#F1F4F8';
const SKY = '#0063B8';
const FONT = "Geist, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export type EmailContent = {
  subject: string;
  /** Plain sentences before the button, escaped here. */
  paragraphs: string[];
  /** Optional short verification/access code highlighted in a monospace block. */
  code?: string;
  /** The button: what it does and where it leads. Without one, the e-mail is a notice. */
  action?: { label: string; url: string };
  secondaryAction?: { label: string; url: string };
  /** Plain sentences after the button, such as how long the link lasts. */
  after?: string[];
  /** The quiet note at the foot: why the person got this, what to do if it was not them. */
  footer: string;
  /** The site the e-mail comes from, linked at the foot and used for the logo. */
  origin: string;
};

export function emailFrame(input: EmailContent) {
  const origin = escapeHtml(input.origin);
  const url = input.action ? escapeHtml(input.action.url) : '';
  const paragraph = (text: string) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:${INK}">${escapeHtml(text)}</p>`;
  const text = [
    'Justisia',
    ...input.paragraphs,
    ...(input.code ? [input.code] : []),
    ...(input.action ? [`${input.action.label}:\n${input.action.url}`] : []),
    ...(input.secondaryAction ? [`${input.secondaryAction.label}:\n${input.secondaryAction.url}`] : []),
    ...(input.after ?? []),
    input.footer,
    input.origin,
  ].join('\n\n');
  const html = `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(input.subject)}</title></head>
<body style="margin:0;background:${PAPER};color:${INK};font-family:${FONT}">
<table role="presentation" style="width:100%;border-collapse:collapse"><tr><td style="padding:32px 16px">
<table role="presentation" style="width:100%;max-width:520px;margin:0 auto;border-collapse:separate;background:#FFFFFF;border-radius:24px;overflow:hidden">
<tr><td style="height:6px;background:${SKY};font-size:0;line-height:0">&nbsp;</td></tr>
<tr><td style="padding:32px">
<p style="margin:0 0 28px"><img src="${origin}/brand/lume-logo-escuro.png" width="40" height="30" alt="" style="vertical-align:middle;border:0"><span style="vertical-align:middle;margin-left:10px;font-size:20px;font-weight:500;letter-spacing:-0.01em;color:${INK}">Justisia</span></p>
<h1 style="margin:0 0 20px;font-size:24px;line-height:1.25;font-weight:400;letter-spacing:-0.02em;color:${INK}">${escapeHtml(input.subject)}</h1>
${input.paragraphs.map(paragraph).join('\n')}
${input.code ? `<p style="margin:24px 0;padding:18px 20px;background:${PAPER};border:1px solid ${LINE};border-radius:16px;font-size:28px;line-height:1.2;font-weight:600;letter-spacing:0.2em;text-align:center;color:${INK};font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace">${escapeHtml(input.code)}</p>` : ''}
${input.action ? `<p style="margin:28px 0"><a href="${url}" style="display:inline-block;padding:13px 22px;background:${INK};color:#F9FBFD;text-decoration:none;border-radius:999px;font-size:15px;font-weight:500">${escapeHtml(input.action.label)}</a></p>` : ''}
${input.secondaryAction ? `<p style="margin:0 0 16px"><a href="${escapeHtml(input.secondaryAction.url)}" style="color:${INK}">${escapeHtml(input.secondaryAction.label)}</a></p>` : ''}
${(input.after ?? []).map(paragraph).join('\n')}
${input.action ? `<p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:${MUTED}">Se o botão não abrir, copie o endereço abaixo para o navegador:<br><a href="${url}" style="color:${INK};word-break:break-all">${url}</a></p>` : ''}
<hr style="border:0;border-top:1px solid ${LINE};margin:24px 0">
<p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:${MUTED}">${escapeHtml(input.footer)}</p>
<p style="margin:0;font-size:13px"><a href="${origin}" style="color:${MUTED}">${origin}</a></p>
</td></tr></table>
</td></tr></table>
</body></html>`;
  return { subject: input.subject, text, html };
}
