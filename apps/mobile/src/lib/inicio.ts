import { localDate, type AgendaActivity } from '@k5/contracts/agenda';
import { MODULE_LABELS } from '@k5/contracts/chat-plan';
import { toolModule } from '@k5/contracts/chat-status';
import type { ArtifactList } from '@k5/contracts/documents/artifacts';
import { formatCnj, groupByProcess, processTitle } from '@k5/contracts/judicial/publication-display';
import type { VaultFile } from '@k5/contracts/vault-case';
import { listActivities } from './agenda';
import { ApiRequestError, apiJson } from './api';
import { dayOf, type CaseTask, type Day, type DayPublication } from './day-overview';

/** The web's Início: three cards under "Precisa de você", six files under "Recentes no Cofre". */
export const NEED_CARDS = 3;
export const DRIVE_CARDS = 6;
const LIST_LIMIT = 50;

/** A pending confirmation, as `/api/approvals` lists it. */
type PendingApproval = { id: string; capabilityName: string; conversationId: string | null; expiresAt: string; createdAt: string };

/** Where a card of "Precisa de você" opens in the app. */
export type NeedTarget =
  | { kind: 'task'; id: string }
  | { kind: 'case'; caseId: string }
  | { kind: 'publications' }
  | { kind: 'conversation'; conversationId: string | null };

/** One card of "Precisa de você", as the web's NeedCard: a short label, a title and one muted line; `late` is a deadline gone by. */
export type NeedCard = { key: string; label: string; title: string; detail: string | null; late: boolean; target: NeedTarget };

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
  return { key: item.key, label, title: item.title, detail, late, target: item.target };
}

function approvalCard(approval: PendingApproval, conversations: Record<string, string>): NeedCard {
  const owner = toolModule(approval.capabilityName);
  return {
    key: `approval:${approval.id}`,
    label: SENDS.test(approval.capabilityName) ? 'Confirmar envio' : 'Confirmar ação',
    title: (approval.conversationId && conversations[approval.conversationId]) || 'Pedido do Lume aguardando você',
    detail: [owner ? MODULE_LABELS[owner] : null, `expira às ${clock(approval.expiresAt)}`].filter(Boolean).join(' · '),
    late: false,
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
    label: publications.length === 1 ? '1 publicação' : `${publications.length} publicações`,
    title: groups.length === 1 ? processTitle({ ...first.publications[0], caseName }) : `${groups.length} processos com publicação hoje`,
    detail: numbers.length ? numbers.slice(0, 2).join(' · ') + (numbers.length > 2 ? ` · +${numbers.length - 2}` : '') : null,
    late: false,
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

/** A Cofre file the person can see, as `/api/vault/documents` lists it. */
type RecentFile = VaultFile & { caseName?: string | null };

/** One item of "Recentes no Cofre": a Lume document of the person's, or a Cofre file. */
export type DriveItem =
  | { key: string; kind: 'document'; id: string; title: string; at: string }
  | { key: string; kind: 'file'; id: string; title: string; mimeType: string; at: string };

/** The web's `driveRecents`: the person's newest Lume documents and Cofre files together, newest first. */
export function driveRecents(artifacts: ArtifactList['artifacts'], files: readonly RecentFile[], max = DRIVE_CARDS): DriveItem[] {
  const items: DriveItem[] = [
    ...artifacts.map(item => ({ key: `artifact:${item.id}`, kind: 'document' as const, id: item.id, title: item.title || 'Documento sem título', at: item.updatedAt })),
    ...files.map(item => ({ key: `file:${item.id}`, kind: 'file' as const, id: item.id, title: item.name, mimeType: item.mimeType, at: item.createdAt })),
  ];
  return items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.key.localeCompare(b.key)).slice(0, max);
}

/** Both lists fail only together, as on the web: one of them still fills the shelf. */
export async function loadRecents(): Promise<DriveItem[]> {
  const [artifacts, files] = await Promise.allSettled([
    apiJson<ArtifactList>(`/api/artifacts?limit=${DRIVE_CARDS}&everywhere=true`),
    apiJson<{ documents: RecentFile[] }>(`/api/vault/documents?limit=${DRIVE_CARDS}`),
  ]);
  if (artifacts.status === 'rejected' && files.status === 'rejected') throw artifacts.reason;
  return driveRecents(artifacts.status === 'fulfilled' ? artifacts.value.artifacts : [], files.status === 'fulfilled' ? files.value.documents : []);
}

/** When it changed, short: "agora", "há 5 min", "há 2 h", "ontem", "07/10". */
export function relativeWhen(at: string, now: Date): string {
  const instant = new Date(at);
  const minutes = Math.floor((now.getTime() - instant.getTime()) / 60_000);
  const day = dayOf(now);
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `há ${minutes} min`;
  if (instant >= day.start) return `há ${Math.floor(minutes / 60)} h`;
  if (instant >= new Date(day.start.getFullYear(), day.start.getMonth(), day.start.getDate() - 1)) return 'ontem';
  return shortDate(localDate(instant));
}

/** "Bom dia" until noon, "Boa tarde" until six, "Boa noite" after (and before five in the morning). */
export function greeting(now: Date): string {
  const hour = now.getHours();
  if (hour >= 5 && hour < 12) return 'Bom dia';
  if (hour >= 12 && hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? '';
