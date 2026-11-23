import type { AgendaActivity } from '@k5/contracts/agenda';
import { formatCnj, groupByProcess, processTitle } from '@k5/contracts/judicial/publication-display';
import { listActivities } from './agenda';
import { ApiRequestError, apiJson } from './api';
import type { CaseTask, Day, DayPublication } from './day-overview';

/** The web's Início: three cards under "Precisa de você". */
export const NEED_CARDS = 3;
const LIST_LIMIT = 50;

/** A pending confirmation, as `/api/approvals` lists it. */
type PendingApproval = { id: string; capabilityName: string; conversationId: string | null; expiresAt: string; createdAt: string };

/** Where a card of "Precisa de você" opens in the app. */
export type NeedTarget =
  | { kind: 'task'; id: string }
  | { kind: 'case'; caseId: string }
  | { kind: 'publications' }
  | { kind: 'conversation'; conversationId: string | null };

/** What a card is about, as the web's NeedCard kind: it picks the card's glyph and the color of its label. */
export type NeedKind = 'late' | 'deadline' | 'send' | 'action' | 'publications';

/** One card of "Precisa de você", as the web's NeedCard: a short label, a title and one muted line. */
export type NeedCard = { key: string; kind: NeedKind; label: string; title: string; detail: string | null; target: NeedTarget };

/** What "Precisa de você" reads; `publications` is null when Processos is not open to the office. */
export type NeedSources = {
  tasks: AgendaActivity[]; caseTasks: CaseTask[]; approvals: PendingApproval[];
  publications: DayPublication[] | null; conversations: Record<string, string>;
};

const shortDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
const clock = (value: string) => new Date(value).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
// Sending reaches someone outside the office; everything else the Lume asks before is an action.
const SENDS = /_(send|reply|forward|share)|^k5_(gmail|whatsapp|messages|email)_/;
const closed = (cause: unknown) => cause instanceof ApiRequestError && (cause.status === 403 || cause.status === 404);

type Deadline = { key: string; title: string; dueOn: string; caseName: string | null; target: NeedTarget };

function deadlineCard(item: Deadline, day: Day): NeedCard {
  const late = item.dueOn < day.today;
  const label = late ? 'Prazo vencido' : item.dueOn === day.today ? 'Prazo hoje' : 'Prazo amanhã';
  const detail = late ? [`Venceu em ${shortDate(item.dueOn)}`, item.caseName].filter(Boolean).join(', ') : item.caseName;
  return { key: item.key, kind: late ? 'late' : 'deadline', label, title: item.title, detail, target: item.target };
}

function approvalCard(approval: PendingApproval, conversations: Record<string, string>): NeedCard {
  const sends = SENDS.test(approval.capabilityName);
  return {
    key: `approval:${approval.id}`,
    kind: sends ? 'send' : 'action',
    label: sends ? 'Confirmar envio' : 'Confirmar ação',
    title: (approval.conversationId && conversations[approval.conversationId]) || 'Pedido do Lume aguardando você',
    detail: `Expira às ${clock(approval.expiresAt)}`,
    target: { kind: 'conversation', conversationId: approval.conversationId },
  };
}

function publicationsCard(publications: DayPublication[]): NeedCard | null {
  const groups = groupByProcess(publications);
  if (!groups.length) return null;
  const first = groups[0];
  const caseName = first.publications.find(item => item.caseName)?.caseName ?? null;
  const caseId = first.publications.find(item => item.caseId)?.caseId;
  const numbers = groups.flatMap(group => { const number = formatCnj(group.cnjNumber); return number ? [number] : []; });
  return {
    key: 'publications',
    kind: 'publications',
    label: publications.length === 1 ? '1 publicação' : `${publications.length} publicações`,
    title: groups.length === 1 ? processTitle({ ...first.publications[0], caseName }) : `${groups.length} processos com publicação hoje`,
    detail: numbers.length ? numbers.slice(0, 2).join(' · ') + (numbers.length > 2 ? ` · +${numbers.length - 2}` : '') : null,
    target: groups.length === 1 && caseId ? { kind: 'case', caseId } : { kind: 'publications' },
  };
}

/**
 * The web's `needsYou`: the most pressing deadline (late, today, then tomorrow), the newest confirmation the Lume
 * waits for and today's publications come first; more deadlines and confirmations fill what is left.
 */
export function needsYou(sources: NeedSources, day: Day, caseNames: Record<string, string>, max = NEED_CARDS): NeedCard[] {
  const deadlines: Deadline[] = [
    ...sources.tasks.flatMap(task => (task.dueOn && task.dueOn <= day.tomorrow
      ? [{ key: `task:${task.id}`, title: task.title, dueOn: task.dueOn, caseName: task.caseId ? caseNames[task.caseId] ?? null : null, target: { kind: 'task', id: task.id } as const }]
      : [])),
    ...sources.caseTasks.filter(task => task.dueOn <= day.tomorrow).map(task => ({
      key: `case-task:${task.id}`, title: task.title, dueOn: task.dueOn, caseName: task.caseName, target: { kind: 'case', caseId: task.caseId } as const,
    })),
  ].sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.title.localeCompare(b.title, 'pt-BR') || a.key.localeCompare(b.key));
  const approvals = [...sources.approvals].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));

  const deadlineCards = deadlines.map(item => deadlineCard(item, day));
  const approvalCards = approvals.map(item => approvalCard(item, sources.conversations));
  const publication = sources.publications ? publicationsCard(sources.publications) : null;
  const firsts = [deadlineCards[0], approvalCards[0], publication].filter((card): card is NeedCard => Boolean(card));
  return [...firsts, ...deadlineCards.slice(1), ...approvalCards.slice(1)].slice(0, max);
}

/**
 * Reads what needs the person, as the web's Início: open tasks due by tomorrow, shared-case tasks, the Lume's
 * pending confirmations and today's publications. A closed module has nothing for them; it is not a failure.
 */
export async function loadNeeds(day: Day): Promise<Omit<NeedSources, 'conversations'>> {
  const [tasks, home, approvals, publications] = await Promise.all([
    listActivities({ kind: 'task', openOnly: true, dueTo: day.tomorrow, limit: LIST_LIMIT }).then(found => found.activities, (cause: unknown) => { if (closed(cause)) return []; throw cause; }),
    apiJson<{ tasks: CaseTask[] }>(`/api/home?today=${day.tomorrow}`),
    apiJson<{ approvals: PendingApproval[] }>('/api/approvals'),
    apiJson<{ publications: DayPublication[] }>(`/api/judicial/publications?from=${day.today}&to=${day.today}&limit=${LIST_LIMIT}`)
      .then(found => found.publications, () => null),
  ]);
  return { tasks, caseTasks: home.tasks, approvals: approvals.approvals, publications };
}

/** "Bom dia" until noon, "Boa tarde" until six, "Boa noite" after (and before five in the morning). */
export function greeting(now: Date): string {
  const hour = now.getHours();
  if (hour >= 5 && hour < 12) return 'Bom dia';
  if (hour >= 12 && hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? '';
