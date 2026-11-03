import type { AgendaActivity } from '@/lib/capabilities/agenda';
import { formatCnj, groupByProcess, processTitle } from '@/lib/judicial/publication-display';
import { taskHref } from '@/lib/office-routes';
import type { CaseTask, Day, JudicialPublication } from './today';

/** A pending confirmation, as `/api/approvals` lists it, with the module that would act. */
export type PendingApproval = { id: string; capabilityName: string; conversationId: string | null; expiresAt: string; createdAt: string; module: string | null };

/**
 * One card of "Precisa de você": a short label in the color of its state, a title, and one muted
 * line. A card opens a place in the canvas (`href`) or a conversation in the panel (`conversationId`).
 */
export type NeedCard = {
  key: string;
  /** What the card is about, for its icon and the color of its label. */
  kind: 'late' | 'deadline' | 'send' | 'action' | 'publications';
  label: string;
  title: string;
  detail: string | null;
  /** The muted line is a process number or a date, set in mono. */
  mono: boolean;
  open: { href: string } | { conversationId: string | null };
};

export type NeedSources = {
  tasks: AgendaActivity[];
  caseTasks: CaseTask[];
  approvals: PendingApproval[];
  /** Null when Processos is not open to the office: no publication card at all. */
  publications: JudicialPublication[] | null;
  /** Conversation titles by id, from the panel's list. */
  conversations: Record<string, string>;
};

export const NEED_CARDS = 3;

const shortDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
const clock = (value: string) => new Date(value).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
// Sending reaches someone outside the office; everything else the Lume asks before is an action.
const SENDS = /_(send|reply|forward|share)|^k5_(gmail|whatsapp|messages|email)_/;

type Deadline = { key: string; title: string; dueOn: string; caseName: string | null; href: string };

function deadlineCard(item: Deadline, day: Day): NeedCard {
  const late = item.dueOn < day.today;
  const label = late ? 'Prazo vencido' : item.dueOn === day.today ? 'Prazo hoje' : 'Prazo amanhã';
  return {
    key: item.key, kind: late ? 'late' : 'deadline', label, title: item.title,
    detail: late ? [`Venceu em ${shortDate(item.dueOn)}`, item.caseName].filter(Boolean).join(', ') : item.caseName,
    mono: false, open: { href: item.href },
  };
}

function approvalCard(approval: PendingApproval, conversations: Record<string, string>): NeedCard {
  const title = (approval.conversationId && conversations[approval.conversationId]) || 'O Lume aguarda sua confirmação';
  const sends = SENDS.test(approval.capabilityName);
  return {
    key: `approval:${approval.id}`,
    kind: sends ? 'send' : 'action',
    label: sends ? 'Confirmar envio' : 'Confirmar ação',
    title,
    detail: `Expira às ${clock(approval.expiresAt)}`,
    mono: false, open: { conversationId: approval.conversationId },
  };
}

function publicationsCard(publications: JudicialPublication[]): NeedCard | null {
  const groups = groupByProcess(publications);
  if (!groups.length) return null;
  const first = groups[0];
  const caseName = first.publications.find((item) => item.caseName)?.caseName ?? null;
  const caseId = first.publications.find((item) => item.caseId)?.caseId;
  const numbers = groups.flatMap((group) => { const number = formatCnj(group.cnjNumber); return number ? [number] : []; });
  const count = publications.length;
  const named = processTitle({ ...first.publications[0], caseName });
  const others = groups.length - 1;
  return {
    key: 'publications',
    kind: 'publications',
    label: count === 1 ? '1 publicação hoje' : `${count} publicações hoje`,
    title: others ? `${named} e mais ${others} ${others === 1 ? 'processo' : 'processos'}` : named,
    detail: numbers[0] ?? null,
    mono: numbers.length > 0,
    open: { href: groups.length === 1 && caseId ? `/app/vault/cases/${encodeURIComponent(caseId)}`
      : groups.length === 1 && first.cnjNumber ? `/app/publications?processo=${encodeURIComponent(first.cnjNumber)}` : '/app/publications' },
  };
}

/**
 * What needs the person today, at most three cards: the most pressing deadline (late, today, then
 * tomorrow), the newest confirmation the Lume waits for, today's publications; then more deadlines
 * and confirmations fill what is left. One of each kind comes first, so a day full of deadlines
 * still shows the waiting confirmation.
 */
export function needsYou(sources: NeedSources, day: Day, caseNames: Record<string, string>, max = NEED_CARDS): NeedCard[] {
  const deadlines: Deadline[] = [
    ...sources.tasks.flatMap((task) => task.dueOn && task.dueOn <= day.tomorrow
      ? [{ key: `task:${task.id}`, title: task.title, dueOn: task.dueOn, caseName: task.caseId ? caseNames[task.caseId] ?? null : null, href: taskHref(task.id) }] : []),
    ...sources.caseTasks.filter((task) => task.dueOn <= day.tomorrow).map((task) => ({
      key: `case-task:${task.id}`, title: task.title, dueOn: task.dueOn, caseName: task.caseName,
      href: `/app/vault/cases/${encodeURIComponent(task.caseId)}?section=tasks&task=${encodeURIComponent(task.id)}`,
    })),
  ].sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.title.localeCompare(b.title, 'pt-BR') || a.key.localeCompare(b.key));
  const approvals = [...sources.approvals].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));

  const deadlineCards = deadlines.map((item) => deadlineCard(item, day));
  const approvalCards = approvals.map((item) => approvalCard(item, sources.conversations));
  const publication = sources.publications ? publicationsCard(sources.publications) : null;

  const firsts = [deadlineCards[0], approvalCards[0], publication].filter((card): card is NeedCard => Boolean(card));
  const rest = [...deadlineCards.slice(1), ...approvalCards.slice(1)];
  return [...firsts, ...rest].slice(0, max);
}
