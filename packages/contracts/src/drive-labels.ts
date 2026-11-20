import { daysUntil } from './case-task';
import type { DriveFolderEntry, DriveItem, DriveTab } from './drive';

/** The Cofre's tabs as the screen names them; `meu-drive` is the Cofre itself. */
export const driveTabLabels: Record<DriveTab, string> = {
  'meu-drive': 'Início',
  casos: 'Casos',
  compartilhados: 'Compartilhados comigo',
  recentes: 'Recentes',
};

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** "2 prazos e 3 tarefas" for a case (tasks with a date are its deadlines), "Compartilhado por Silva Advogados" when another office shared it. */
export function folderMeta(entry: DriveFolderEntry): string {
  if (entry.kind === 'case') {
    if (entry.meta.ownerOfficeName) return `Compartilhado por ${entry.meta.ownerOfficeName}`;
    const others = Math.max(0, entry.meta.openTasks - entry.meta.openDeadlines);
    const parts = [entry.meta.openDeadlines ? plural(entry.meta.openDeadlines, 'prazo', 'prazos') : '', others ? plural(others, 'tarefa', 'tarefas') : ''].filter(Boolean);
    return parts.join(' e ') || 'Nada pendente';
  }
  const parts = [entry.meta.folderCount ? plural(entry.meta.folderCount, 'pasta', 'pastas') : '', entry.meta.itemCount ? plural(entry.meta.itemCount, 'item', 'itens') : ''].filter(Boolean);
  return parts.join(' e ') || 'Vazia';
}

/**
 * A folder's line and the color of its state: a case whose nearest deadline is late or at most a day
 * away says so; everything else reads as `folderMeta`. `today` is unknown until the browser's clock is.
 */
export function folderStatus(entry: DriveFolderEntry, today: string | null): { text: string; tone: 'danger' | 'warning' | 'muted' } {
  const due = entry.kind === 'case' && !entry.meta.ownerOfficeName ? entry.meta.nextDueOn : null;
  if (due && today) {
    const days = daysUntil(due, today);
    if (days < 0) return { text: days === -1 ? 'Prazo venceu ontem' : `Prazo venceu em ${due.slice(8, 10)}/${due.slice(5, 7)}`, tone: 'danger' };
    if (days <= 1) return { text: days === 0 ? 'Prazo hoje' : 'Prazo amanhã', tone: 'warning' };
  }
  return { text: folderMeta(entry), tone: 'muted' };
}

/** The cases of the Cofre's first tab: nearest deadline first, then those with no deadline as the listing had them. */
export function casesByUrgency(cases: readonly DriveFolderEntry[]): DriveFolderEntry[] {
  const due = (entry: DriveFolderEntry) => (entry.kind === 'case' ? entry.meta.nextDueOn : null) ?? '9999-12-31';
  return [...cases].sort((a, b) => due(a).localeCompare(due(b)));
}

/** The cases of the Casos tab, whose order does not change from one day to the next. */
export function casesByName(cases: readonly DriveFolderEntry[]): DriveFolderEntry[] {
  return [...cases].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

/** Who can read it, when that is worth saying: "Só você vê", "Liberado no caso", "Nota do caso". */
export function itemNote(item: DriveItem): string | null {
  if (item.kind === 'case-page') return 'Nota do caso';
  if (item.kind === 'lume-document') return item.released ? 'Liberado no caso' : item.private ? 'Só você vê' : null;
  return null;
}

/** A document released to its case is done with its review; the rest of an item's line stays quiet. */
export const itemTone = (item: DriveItem): 'success' | 'muted' => item.kind === 'lume-document' && item.released ? 'success' : 'muted';

/** Recentes and Compartilhados mix items from the Drive and from cases, so their lines say where each lives. */
export const showsItemPlace = (tab: DriveTab) => tab === 'recentes' || tab === 'compartilhados';

/**
 * Where an item lives: "Caso Silva" for a case's (just "Caso" when the person does not see that
 * case), "Cofre" for the person's own, and "Recebido em Mensagens" for a file someone sent from
 * their own Library, which is not this person's Drive.
 */
export function itemPlace(item: DriveItem, tab: DriveTab): string {
  if (item.place === 'case') return item.caseName ? `Caso ${item.caseName}` : 'Caso';
  return tab === 'compartilhados' ? 'Recebido em Mensagens' : 'Cofre';
}
