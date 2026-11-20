/** How Mensagens writes its times, on the web and in the app. */
const dateFormat = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
/** Under each message: "dd/mm, hh:mm". */
export function messageDate(value: string) { return dateFormat.format(new Date(value)); }

const timeFormat = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const dayFormat = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' });
const dayKey = (date: Date) => date.toDateString();
/** The time at the end of a conversation row: "10:42" today, "ontem", then "dd/mm". */
export function messageWhen(value: string, now = new Date()) {
  const date = new Date(value);
  if (dayKey(date) === dayKey(now)) return timeFormat.format(date);
  if (dayKey(date) === dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return 'ontem';
  return dayFormat.format(date);
}

/** The labels of a message's delivery, a shared document and a case invitation, as the conversation shows them. */
export const emailDeliveryLabels = { pending: 'Aguardando envio por e-mail', accepted: 'E-mail aceito para envio', retry: 'Aguardando nova tentativa de e-mail', unknown: 'Envio por e-mail não confirmado', failed: 'E-mail não enviado', cancelled: 'Envio por e-mail cancelado' } as const;
export const documentShareLabels = { active: 'Acesso disponível', pending_claim: 'Aguarda confirmação', revoked: 'Acesso removido', unavailable: 'Documento indisponível' } as const;
export const documentShareTones = { active: 'success', pending_claim: 'warning', revoked: 'muted', unavailable: 'muted' } as const;
export const caseInvitationTones = { pending: 'warning', accepted: 'success', declined: 'muted', revoked: 'muted', expired: 'muted' } as const;
export const caseInvitationLabels = { pending: 'Aguarda aceite', accepted: 'Convite aceito', declined: 'Convite recusado', revoked: 'Convite cancelado', expired: 'Convite expirado' } as const;
/** Where a contact comes from, under their name in "Nova mensagem". */
export const contactSourceLabels = { associate: 'Associado', case_participant: 'Participante de caso' } as const;
