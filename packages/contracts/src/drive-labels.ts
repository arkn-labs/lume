import type { DriveFolderEntry, DriveItem, DriveTab } from './drive';

/** The Cofre's tabs as the screen names them; `meu-drive` is the Cofre itself. */
export const driveTabLabels: Record<DriveTab, string> = {
  'meu-drive': 'Cofre',
  casos: 'Casos',
  compartilhados: 'Compartilhados comigo',
  recentes: 'Recentes',
};

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** "2 prazos · 3 tarefas" for a case (tasks with a date are its deadlines), "com Silva Advogados" when another office shared it. */
export function folderMeta(entry: DriveFolderEntry): string {
  if (entry.kind === 'case') {
    if (entry.meta.ownerOfficeName) return `com ${entry.meta.ownerOfficeName}`;
    const others = Math.max(0, entry.meta.openTasks - entry.meta.openDeadlines);
    const parts = [entry.meta.openDeadlines ? plural(entry.meta.openDeadlines, 'prazo', 'prazos') : '', others ? plural(others, 'tarefa', 'tarefas') : ''].filter(Boolean);
    return parts.join(' · ') || 'Nada pendente';
  }
  const parts = [entry.meta.folderCount ? plural(entry.meta.folderCount, 'pasta', 'pastas') : '', entry.meta.itemCount ? plural(entry.meta.itemCount, 'item', 'itens') : ''].filter(Boolean);
  return parts.join(' · ') || 'Vazia';
}

/** Who can read it, when that is worth saying: "só você", "liberado no caso", "nota do caso". */
export function itemNote(item: DriveItem): string | null {
  if (item.kind === 'case-page') return 'nota do caso';
  if (item.kind === 'lume-document') return item.released ? 'liberado no caso' : item.private ? 'só você' : null;
  return null;
}

/** Recentes and Compartilhados mix items from the Drive and from cases, so their lines say where each lives. */
export const showsItemPlace = (tab: DriveTab) => tab === 'recentes' || tab === 'compartilhados';

/**
 * Where an item lives: "Caso · Silva" for a case's (just "Caso" when the person does not see that
 * case), "Cofre" for the person's own, and "Recebido em Mensagens" for a file someone sent from
 * their own Library, which is not this person's Drive.
 */
export function itemPlace(item: DriveItem, tab: DriveTab): string {
  if (item.place === 'case') return item.caseName ? `Caso · ${item.caseName}` : 'Caso';
  return tab === 'compartilhados' ? 'Recebido em Mensagens' : 'Cofre';
}
