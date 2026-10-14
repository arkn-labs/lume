const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function verificationEmail(input: { url: string; changeEmail: boolean }) {
  const subject = input.changeEmail ? 'Confirme seu novo e-mail no Lume' : 'Confirme seu cadastro no Lume';
  const introduction = input.changeEmail
    ? 'Você pediu para trocar o endereço de e-mail da sua conta no Lume.'
    : 'Você pediu a criação de uma conta no Lume, o aplicativo para organizar seu escritório jurídico.';
  const instruction = input.changeEmail
    ? 'Confirme este endereço para passar a usá-lo ao entrar na sua conta. Até a confirmação, o e-mail anterior continua válido.'
    : 'Confirme seu endereço de e-mail para acessar seu escritório.';
  const action = input.changeEmail ? 'Confirmar novo e-mail' : 'Confirmar meu cadastro';
  const notice = input.changeEmail
    ? 'Se você não pediu a troca, ignore esta mensagem. O endereço da sua conta continuará o mesmo.'
    : 'Se você não solicitou este cadastro, ignore esta mensagem.';
  const url = escapeHtml(input.url);
  const origin = new URL(input.url).origin;
  return {
    subject,
    text: `Lume\n\n${introduction}\n\n${instruction}\n\n${action}:\n${input.url}\n\nEste link é válido por 24 horas.\n\n${notice}\n\n${origin}`,
    html: `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${subject}</title></head>
<body style="margin:0;background:#FDFDFB;color:#1C1B19;font-family:Arial,sans-serif">
<table role="presentation" style="width:100%;border-collapse:collapse"><tr><td style="padding:32px 16px">
<table role="presentation" style="width:100%;max-width:520px;margin:0 auto;border-collapse:collapse;background:#FFFFFF;border:1px solid #EBEAE7;border-top:3px solid #E08A6B"><tr><td style="padding:32px">
<p style="margin:0 0 24px;font-size:28px;font-weight:bold">Lume</p>
<h1 style="margin:0 0 20px;font-size:22px;line-height:1.3">${subject}</h1>
<p style="line-height:1.6">${introduction}</p>
<p style="line-height:1.6">${instruction}</p>
<p style="margin:28px 0"><a href="${url}" style="display:inline-block;padding:14px 22px;background:#1C1B19;color:#FAFAF8;text-decoration:none;border-radius:6px;font-weight:bold">${action}</a></p>
<p style="line-height:1.6">Este link é válido por 24 horas.</p>
<p style="font-size:13px;line-height:1.6;color:#6D6C6A">Se o botão não abrir, copie o endereço abaixo para o navegador:<br><a href="${url}" style="color:#1C1B19;word-break:break-all">${url}</a></p>
<hr style="border:0;border-top:1px solid #EBEAE7;margin:24px 0">
<p style="font-size:13px;line-height:1.6;color:#6D6C6A">${notice}</p>
<p style="font-size:13px"><a href="${escapeHtml(origin)}" style="color:#1C1B19">${escapeHtml(origin)}</a></p>
</td></tr></table></td></tr></table>
</body></html>`,
  };
}
