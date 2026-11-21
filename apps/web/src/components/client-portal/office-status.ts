import type { StatusTone } from '@/components/canvas/canvas-controls';
import type { PortalClientState, PortalOverviewItem } from '@/lib/client-portal/overview-contracts';
import { CapabilityRequestError } from '@/lib/query/workspace-query';

/*
 * The lawyer's side of the portal in a few colored words: the same phrases on Início, the clients
 * list and the client's page. Red is late, amber waits for someone, green arrived or got done.
 */
export type PortalLine = { text: string; tone: StatusTone };

/** The overview refuses people who only see shared cases; for them the portal is simply not there. */
export const portalHidden = (error: unknown) => error instanceof CapabilityRequestError && ['403', 'FORBIDDEN', '401', 'UNAUTHENTICATED'].includes(error.code);

const count = (value: number, one: string, many: string) => value === 1 ? `1 ${one}` : `${value} ${many}`;
const dayKey = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' });
const shortDay = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' });

/** How long ago: "agora", "há 5 min", "há 3 h", "ontem", "há 4 dias", then the date. */
export function since(value: string, now = Date.now()) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const minutes = Math.floor((now - date.getTime()) / 60_000);
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `há ${minutes} min`;
  if (dayKey.format(date) === dayKey.format(now)) return `há ${Math.floor(minutes / 60)} h`;
  const days = Math.round((Date.parse(dayKey.format(now)) - Date.parse(dayKey.format(date))) / 86_400_000);
  if (days === 1) return 'ontem';
  if (days < 30) return `há ${days} dias`;
  return `em ${shortDay.format(date)}`;
}

/** What waits, most urgent first: late requests, unanswered messages, unsigned documents. */
export function portalCountLines({ overdueTasks, unreadMessages, pendingSignatures }: { overdueTasks: number; unreadMessages: number; pendingSignatures: number }): PortalLine[] {
  const lines: PortalLine[] = [];
  if (overdueTasks) lines.push({ text: overdueTasks === 1 ? 'Pendência atrasada' : `${overdueTasks} pendências atrasadas`, tone: 'danger' });
  if (unreadMessages) lines.push({ text: count(unreadMessages, 'mensagem', 'mensagens'), tone: 'warning' });
  if (pendingSignatures) lines.push({ text: pendingSignatures === 1 ? 'Assinatura pendente' : `${pendingSignatures} assinaturas pendentes`, tone: 'warning' });
  return lines;
}

/** The access itself. `long` adds the last access, for the client's own page. */
export function portalStateLine(state: PortalClientState, lastAccessAt: string | null, { long = false } = {}): PortalLine | null {
  switch (state) {
    case 'active': return { text: long && lastAccessAt ? `Portal ativo, último acesso ${since(lastAccessAt)}` : 'Portal ativo', tone: long ? 'success' : 'muted' };
    case 'invited': return { text: long ? 'Convite enviado, ainda não aceito' : 'Convite enviado', tone: long ? 'warning' : 'muted' };
    case 'expired': return { text: 'Convite expirado', tone: 'warning' };
    case 'revoked': return long ? { text: 'Portal desativado', tone: 'muted' } : null;
    case 'none': return long ? { text: 'Sem portal', tone: 'muted' } : null;
  }
}

/** One row of Início's "Com clientes": what happened, in color, and since when. */
export function overviewLine(item: PortalOverviewItem, now = Date.now()): PortalLine & { when: string } {
  switch (item.kind) {
    case 'message_unread': return { text: count(item.unreadCount, 'mensagem', 'mensagens'), tone: 'warning', when: since(item.oldestUnreadAt, now) };
    case 'task_overdue': return { text: 'Pendência atrasada', tone: 'danger', when: item.overdueDays === 1 ? 'venceu ontem' : `venceu há ${item.overdueDays} dias` };
    case 'signature_pending': return { text: item.viewed ? 'Abriu e não assinou' : 'Assinatura pendente', tone: 'warning', when: since(item.requestedAt, now) };
    case 'signature_signed': return { text: 'Assinou', tone: 'success', when: since(item.signedAt, now) };
    case 'file_uploaded': return { text: item.fileKind === 'proof' ? 'Enviou comprovante' : 'Enviou arquivo', tone: 'success', when: since(item.uploadedAt, now) };
    case 'task_completed': return { text: 'Concluiu pendência', tone: 'success', when: since(item.doneAt, now) };
    case 'envelope_pending': return {
      text: item.signedCount ? `${item.signedCount} de ${item.signerCount} assinaram` : 'Assinatura pendente', tone: 'warning',
      // Close to the deadline the row says when it ends; otherwise how long it has waited.
      when: item.expiresAt && Date.parse(item.expiresAt) - now < 48 * 3_600_000 ? `vence ${shortDay.format(new Date(item.expiresAt))}` : since(item.sentAt, now),
    };
    case 'envelope_completed': return { text: item.signerCount > 1 ? 'Todos assinaram' : 'Assinou', tone: 'success', when: since(item.completedAt, now) };
  }
}

/** Items that wait for someone, as opposed to what already arrived. */
export const openKinds = new Set<PortalOverviewItem['kind']>(['message_unread', 'task_overdue', 'signature_pending', 'envelope_pending']);
