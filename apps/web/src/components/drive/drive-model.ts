import { driveTabs, type DriveFolderEntry, type DriveItem, type DriveListing, type DriveTab } from '@/lib/drive';
import { daysUntil } from '@/components/casos/case-page-model';
import { dueTone } from '@/components/canvas/status';
import { fileKind, relativeWhen, type FileKind } from '@/components/inicio/drive-recents';

/**
 * The Drive screen's rules, kept free of React so they can be tested on their own: which tab an
 * address names, where a tab or folder leads, and the one muted line under each folder and item.
 */

export const DRIVE_PATH = '/app/vault';

export const driveTabLabels: Record<DriveTab, string> = {
  'meu-drive': 'Início',
  casos: 'Casos',
  arquivos: 'Arquivos',
  compartilhados: 'Compartilhados comigo',
  recentes: 'Recentes',
};

/** The tab an address names; anything unknown is Meu Drive. */
export function driveTabOf(value: string | null | undefined): DriveTab {
  return (driveTabs as readonly string[]).includes(value ?? '') ? value as DriveTab : 'meu-drive';
}

const supportsFolders = (tab: DriveTab) => tab === 'meu-drive' || tab === 'arquivos';

/** Only Início (`meu-drive`) and Arquivos open Drive folders: elsewhere a folder id is dropped. */
export function driveLocation(tab: string | null | undefined, folderId: string | null | undefined): { tab: DriveTab; folderId: string | null } {
  const chosen = driveTabOf(tab);
  return { tab: chosen, folderId: supportsFolders(chosen) && folderId ? folderId : null };
}

/** A tab's or a folder's address. The Cofre tab (`meu-drive`) is the module itself, so its root has no parameter. */
export function driveScreenHref(tab: DriveTab, folderId: string | null = null): string {
  const params = new URLSearchParams();
  if (tab !== 'meu-drive') params.set('tab', tab);
  if (supportsFolders(tab) && folderId) params.set('folderId', folderId);
  return params.size ? `${DRIVE_PATH}?${params}` : DRIVE_PATH;
}

/** What the screen reads from `GET /api/drive`; a `cursor` asks for the page after it. */
export function driveApiHref(tab: DriveTab, folderId: string | null, cursor: string | null = null): string {
  const params = new URLSearchParams({ tab });
  if (supportsFolders(tab) && folderId) params.set('folderId', folderId);
  if (cursor) params.set('cursor', cursor);
  return `/api/drive?${params}`;
}

/**
 * The pages read so far as one listing: the trail and the folders of the first page, the items of all
 * of them in order, each once (an item that changed between two reads may come back on a later page),
 * and the cursor of the last page.
 */
export function mergeDrivePages(pages: readonly DriveListing[]): DriveListing | undefined {
  const [first] = pages;
  if (!first) return undefined;
  const seen = new Set<string>();
  const items: DriveItem[] = [];
  for (const page of pages) {
    for (const item of page.items) {
      const key = `${item.kind}:${item.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(item);
    }
  }
  const nextCursor = pages.at(-1)!.nextCursor;
  return { path: first.path, folders: first.folders, items, hasMore: Boolean(nextCursor), nextCursor };
}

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
    if (days < 0) return { text: days === -1 ? 'Prazo venceu ontem' : `Prazo venceu em ${due.slice(8, 10)}/${due.slice(5, 7)}`, tone: dueTone(days) };
    if (days <= 1) return { text: days === 0 ? 'Prazo hoje' : 'Prazo amanhã', tone: dueTone(days) };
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

/** A Lume document is drawn as a sheet; a file by its type, from its name or else its media type. */
export function driveItemKind(item: DriveItem): 'lume' | FileKind {
  if (item.kind !== 'file') return 'lume';
  const byName = fileKind(item.title);
  if (byName !== 'file' || !item.mediaType) return byName;
  if (item.mediaType === 'application/pdf') return 'pdf';
  if (item.mediaType.startsWith('image/')) return 'image';
  if (item.mediaType.includes('spreadsheet') || item.mediaType === 'text/csv') return 'sheet';
  if (item.mediaType.includes('wordprocessing') || item.mediaType === 'text/plain') return 'doc';
  if (item.mediaType.includes('presentation')) return 'slides';
  if (item.mediaType.startsWith('audio/')) return 'audio';
  if (item.mediaType.startsWith('video/')) return 'video';
  return 'file';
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

// Presentations, audio and video got their own icon and color in the visual pass of 10/12/2026; their
// row text stays "Arquivo", as before, until the copy is reviewed.
const kindLabels: Record<'lume' | FileKind, string> = { lume: 'Documento', pdf: 'PDF', doc: 'Texto', sheet: 'Planilha', slides: 'Arquivo', image: 'Imagem', audio: 'Arquivo', video: 'Arquivo', file: 'Arquivo' };

/**
 * A card's one line: who reads it when that is worth saying ("Só você vê"), otherwise when it changed.
 * Where items mix, the place leads, so a narrow card cuts the time rather than the case ("Caso Silva, há 2 h").
 */
export function itemCardMeta(item: DriveItem, now: Date | null, tab?: DriveTab): string {
  const when = now ? relativeWhen(item.updatedAt, now) : '';
  if (tab && showsItemPlace(tab)) return [itemPlace(item, tab), when].filter(Boolean).join(', ');
  return itemNote(item) ?? when;
}

/**
 * A row's one line, its date sitting at the row's end: who reads it when that is worth saying,
 * otherwise what it is ("PDF"). Where items mix, the place takes that spot ("Caso Silva").
 */
export function itemRowDetail(item: DriveItem, tab?: DriveTab): string {
  if (tab && showsItemPlace(tab)) return itemPlace(item, tab);
  return itemNote(item) ?? kindLabels[driveItemKind(item)];
}

/**
 * Only a Library file of Meu Drive and the person's own Lume document change folders. A file in
 * Recentes may belong to a case, and the listing does not say which, so it moves only from Meu Drive.
 */
export function canMoveItem(item: DriveItem, tab: DriveTab): item is DriveItem & { kind: 'file' | 'lume-document' } {
  if (item.kind === 'lume-document') return tab !== 'compartilhados';
  return item.kind === 'file' && supportsFolders(tab);
}

/** The listing narrowed by the search field, by name, ignoring case and accents. */
export function filterListing(listing: Pick<DriveListing, 'folders' | 'items'>, query: string) {
  const fold = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR');
  const needle = fold(query.trim());
  if (!needle) return { folders: listing.folders, items: listing.items };
  return {
    folders: listing.folders.filter((folder) => fold(folder.name).includes(needle)),
    items: listing.items.filter((item) => fold(item.title).includes(needle)),
  };
}

/** The one quiet sentence of an empty tab. */
export function emptyMessage(tab: DriveTab, folderId: string | null): string {
  if (tab === 'meu-drive') return folderId ? 'Esta pasta está vazia.' : 'Crie uma pasta ou envie um arquivo para começar.';
  if (tab === 'arquivos') return folderId ? 'Esta pasta está vazia.' : 'Nenhuma pasta ou arquivo ainda. Crie uma pasta ou envie um arquivo em Novo.';
  if (tab === 'casos') return 'Nenhum caso ainda. Crie o primeiro em Novo.';
  if (tab === 'compartilhados') return 'Nada foi compartilhado com você ainda.';
  return 'Nenhum arquivo recente.';
}
