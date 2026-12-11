import { Temporal } from '@js-temporal/polyfill';
import type { NotificationCategory, NotificationEventType } from './contracts';

export const DEFAULT_TIMEZONE = 'America/Sao_Paulo';

export function isTimeZone(value: string): boolean {
  try {
    Temporal.Now.instant().toZonedDateTimeISO(value);
    return true;
  } catch {
    return false;
  }
}

export function categoryForEvent(type: NotificationEventType): NotificationCategory {
  if (type.startsWith('agenda.')) return 'agenda';
  if (type.startsWith('vault.')) return 'vault';
  if (type.startsWith('documents.')) return 'documents';
  if (type.startsWith('judicial.')) return 'judicial';
  if (type.startsWith('honorarios.')) return 'honorarios';
  return 'system';
}

export function reminderInstant(input: {
  kind: 'task' | 'meeting';
  dueOn: string | null;
  startsAt: string | null;
  timezone: string;
}): { dueAt: string; expiresAt: string; rule: 'task_due' | 'meeting_soon' } | null {
  if (input.kind === 'meeting' && input.startsAt) {
    const starts = Temporal.Instant.from(input.startsAt);
    return {
      dueAt: starts.subtract({ minutes: 30 }).toString({ smallestUnit: 'millisecond' }),
      expiresAt: starts.toString({ smallestUnit: 'millisecond' }),
      rule: 'meeting_soon',
    };
  }
  if (input.kind !== 'task' || !input.dueOn) return null;
  const date = Temporal.PlainDate.from(input.dueOn);
  const due = date.toPlainDateTime({ hour: 9 }).toZonedDateTime(input.timezone, { disambiguation: 'compatible' });
  const end = date.add({ days: 1 }).toPlainDateTime().toZonedDateTime(input.timezone, { disambiguation: 'compatible' });
  return {
    dueAt: due.toInstant().toString({ smallestUnit: 'millisecond' }),
    expiresAt: end.toInstant().toString({ smallestUnit: 'millisecond' }),
    rule: 'task_due',
  };
}

export function quietUntil(input: {
  now: string;
  timezone: string;
  enabled: boolean;
  start: string | null;
  end: string | null;
}): string | null {
  if (!input.enabled || !input.start || !input.end || input.start === input.end) return null;
  const now = Temporal.Instant.from(input.now).toZonedDateTimeISO(input.timezone);
  const [startHour, startMinute] = input.start.split(':').map(Number);
  const [endHour, endMinute] = input.end.split(':').map(Number);
  const minutes = now.hour * 60 + now.minute;
  const start = startHour * 60 + startMinute;
  const end = endHour * 60 + endMinute;
  const wraps = start > end;
  const quiet = wraps ? minutes >= start || minutes < end : minutes >= start && minutes < end;
  if (!quiet) return null;
  const endDate = wraps && minutes >= start ? now.toPlainDate().add({ days: 1 }) : now.toPlainDate();
  return endDate.toPlainDateTime({ hour: endHour, minute: endMinute })
    .toZonedDateTime(input.timezone, { disambiguation: 'compatible' }).toInstant().toString({ smallestUnit: 'millisecond' });
}

export function eventCopy(type: NotificationEventType, data: Record<string, unknown>, userId: string) {
  const activity = typeof data.activityTitle === 'string' ? data.activityTitle : 'uma atividade';
  switch (type) {
    case 'honorarios.charge.soon':
      return { title: 'Cobrança vence em 3 dias', summary: 'Confira a cobrança de honorários e o envio ao cliente.' };
    case 'honorarios.charge.due':
      return { title: 'Cobrança vence hoje', summary: 'Confira o pagamento dos honorários ou lembre o cliente.' };
    case 'honorarios.charge.overdue':
      return { title: 'Honorários em atraso', summary: 'Há uma cobrança pendente. Confira o pagamento e entre em contato com o cliente.' };
    case 'honorarios.charge.paid':
      return {
        title: 'Pagamento recebido pelo Asaas',
        summary: data.origin === 'reimbursement'
          ? 'O Asaas confirmou o pagamento de uma parcela de reembolso de custas.'
          : 'O Asaas confirmou o pagamento de uma parcela, já lançado no honorário.',
      };
    case 'agenda.activity.assigned':
      if (data.previousAssigneeId === userId && data.assigneeId !== userId) {
        return { title: 'Responsabilidade alterada', summary: `Você não é mais responsável por ${activity}.` };
      }
      return { title: 'Nova atribuição', summary: `Você agora é responsável por ${activity}.` };
    case 'agenda.activity.changed':
      return { title: 'Atividade atualizada', summary: `${activity} teve uma alteração relevante.` };
    case 'agenda.task.due':
      return { title: 'Tarefa com vencimento hoje', summary: `${activity} vence hoje.` };
    case 'agenda.meeting.soon':
      return { title: 'Reunião em 30 minutos', summary: `${activity} começa em breve.` };
    case 'vault.processing.completed':
      return { title: 'Processamento concluído', summary: 'Um documento terminou de ser processado.' };
    case 'vault.processing.failed':
      return { title: 'Não foi possível processar', summary: 'Um documento não pôde ser processado.' };
    case 'vault.index.ready':
      return { title: 'Documento disponível na busca', summary: 'A indexação de um documento foi concluída.' };
    case 'vault.index.failed':
      return { title: 'Documento fora da busca semântica', summary: 'A indexação de um documento não pôde ser concluída.' };
    case 'documents.run.completed':
      return { title: 'Documento pronto', summary: 'Uma cronologia ou minuta ficou pronta.' };
    case 'documents.run.failed':
      return { title: 'Falha na geração', summary: 'Uma cronologia ou minuta não pôde ser concluída.' };
    case 'documents.verification.available':
      return { title: 'Verificação disponível', summary: 'Há um resultado de verificação para revisar.' };
    case 'judicial.publication.new':
      return { title: 'Nova publicação', summary: typeof data.watchId === 'string' ? 'Há uma nova publicação para uma OAB acompanhada no DJEN.' : 'Há uma nova publicação em um caso acompanhado.' };
    case 'judicial.publication.corrected':
      return { title: 'Publicação corrigida', summary: 'Uma publicação acompanhada recebeu correção.' };
    case 'judicial.movement.new':
      return {
        title: 'Novo andamento',
        summary: typeof data.movementCount === 'number' && data.movementCount > 1
          ? `Há ${data.movementCount} andamentos novos em um processo acompanhado.`
          : 'Há um andamento novo em um processo acompanhado.',
      };
    case 'judicial.collection.failed':
      return { title: 'Coleta judicial incompleta', summary: 'Uma fonte acompanhada precisa de atenção.' };
    case 'portal.message.received':
      return { title: 'Nova mensagem de cliente', summary: `${typeof data.clientName === 'string' ? data.clientName : 'Um cliente'} escreveu no portal do cliente.` };
    case 'portal.document.signed':
      return { title: 'Documento assinado', summary: `${typeof data.clientName === 'string' ? data.clientName : 'Um cliente'} assinou um documento no portal do cliente.` };
    case 'portal.task.completed':
      return { title: 'Pendência concluída pelo cliente', summary: `${typeof data.clientName === 'string' ? data.clientName : 'Um cliente'} marcou uma pendência como feita no portal.` };
    case 'portal.access.activated':
      return { title: 'Cliente ativou o acesso', summary: `${typeof data.clientName === 'string' ? data.clientName : 'Um cliente'} criou a senha e entrou no portal do cliente.` };
    case 'portal.file.uploaded':
      return data.fileKind === 'proof'
        ? { title: 'Comprovante enviado pelo cliente', summary: `${typeof data.clientName === 'string' ? data.clientName : 'Um cliente'} enviou um comprovante no portal do cliente.` }
        : { title: 'Documento enviado pelo cliente', summary: `${typeof data.clientName === 'string' ? data.clientName : 'Um cliente'} enviou um arquivo no portal do cliente.` };
    case 'portal.proposal.answered':
      return { title: 'Cliente respondeu à proposta', summary: `${typeof data.clientName === 'string' ? data.clientName : 'Um cliente'} respondeu a uma proposta de honorários no portal do cliente.` };
    case 'portal.proposal.accepted':
      return { title: 'Proposta aceita', summary: `${typeof data.clientName === 'string' ? data.clientName : 'Um cliente'} aceitou uma proposta de honorários no portal do cliente.` };
    case 'portal.proposal.declined':
      return { title: 'Proposta recusada', summary: `${typeof data.clientName === 'string' ? data.clientName : 'Um cliente'} recusou uma proposta de honorários no portal do cliente.` };
    case 'sign.envelope.signed':
    case 'sign.envelope.declined': {
      const who = typeof data.signerName === 'string' ? data.signerName : 'Um signatário';
      const what = typeof data.title === 'string' ? `“${data.title}”` : 'um documento';
      const counted = typeof data.signed === 'number' && typeof data.total === 'number';
      if (type === 'sign.envelope.declined') {
        return { title: 'Assinatura recusada', summary: `${who} recusou assinar ${what}. O envelope foi encerrado${counted ? ` com ${data.signed} de ${data.total} assinaturas` : ''}.` };
      }
      if (data.last === true) {
        return { title: 'Todos assinaram', summary: `${who} assinou ${what}${counted && Number(data.total) > 1 ? `, a última das ${data.total} assinaturas` : ''}. O PDF está sendo selado.` };
      }
      return { title: 'Nova assinatura', summary: `${who} assinou ${what}.${counted ? ` ${data.signed} de ${data.total} já assinaram.` : ''}` };
    }
    case 'system.push.test':
      return { title: 'Notificação de teste', summary: 'Este dispositivo está pronto para receber avisos da Justisia.' };
    case 'system.security.new_device':
      return { title: 'Entrada de um novo dispositivo', summary: 'Sua conta foi acessada de um dispositivo novo. Se não foi você, troque a senha e encerre a sessão em Perfil.' };
    case 'system.security.sign_in_failures':
      return { title: 'Várias senhas erradas seguidas', summary: `Erraram a senha da sua conta ${typeof data.count === 'number' ? `${data.count} vezes` : 'várias vezes'} em poucos minutos. Se não foi você, troque a senha.` };
    case 'system.security.bulk_download':
      return { title: 'Muitos downloads em pouco tempo', summary: `Foram ${typeof data.count === 'number' ? `${data.count} downloads` : 'muitos downloads'} de documentos em poucos minutos. Confira a Atividade.` };
    case 'system.feedback.resolved':
      return { title: 'Seu relato foi resolvido', summary: typeof data.ticketNumber === 'number' ? `O relato #${data.ticketNumber} foi resolvido. Veja a resposta em Feedback.` : 'Um relato seu foi resolvido. Veja a resposta em Feedback.' };
  }
}
