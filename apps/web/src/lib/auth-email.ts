import { emailFrame } from './email-frame';

export function verificationEmail(input: { url: string; changeEmail: boolean }) {
  const subject = input.changeEmail ? 'Confirme seu novo e-mail no Tensor Jud' : 'Confirme seu cadastro no Tensor Jud';
  const introduction = input.changeEmail
    ? 'Você pediu para trocar o endereço de e-mail da sua conta no Tensor Jud.'
    : 'Você pediu a criação de uma conta no Tensor Jud, o aplicativo para organizar seu escritório jurídico.';
  const instruction = input.changeEmail
    ? 'Confirme este endereço para passar a usá-lo ao entrar na sua conta. Até a confirmação, o e-mail anterior continua válido.'
    : 'Confirme seu endereço de e-mail para acessar seu escritório.';
  const action = input.changeEmail ? 'Confirmar novo e-mail' : 'Confirmar meu cadastro';
  const notice = input.changeEmail
    ? 'Se você não pediu a troca, ignore esta mensagem. O endereço da sua conta continuará o mesmo.'
    : 'Se você não solicitou este cadastro, ignore esta mensagem.';
  return emailFrame({
    subject, paragraphs: [introduction, instruction], action: { label: action, url: input.url },
    after: ['Este link é válido por 24 horas.'], footer: notice, origin: new URL(input.url).origin,
  });
}

/** The link to choose a new password; nothing changes until the person uses it. */
export function passwordResetEmail(input: { url: string }) {
  return emailFrame({
    subject: 'Redefina sua senha no Tensor Jud',
    paragraphs: ['Você pediu para redefinir a senha da sua conta no Tensor Jud.', 'Abra o link para escolher uma nova senha.'],
    action: { label: 'Redefinir minha senha', url: input.url },
    footer: 'Se você não fez o pedido, ignore esta mensagem. Sua senha continua a mesma.',
    origin: new URL(input.url).origin,
  });
}

/** Sent to the current address when someone asks to move the account to another one. */
export function emailChangeNotice(input: { newEmail: string; origin: string }) {
  return emailFrame({
    subject: 'Pedido de troca do seu e-mail no Tensor Jud',
    paragraphs: [`Pediram para trocar o e-mail da sua conta no Tensor Jud para ${input.newEmail}. Nada muda até esse endereço confirmar a troca.`],
    footer: 'Se não foi você, troque sua senha em Perfil e encerre as outras sessões.',
    origin: input.origin,
  });
}
