import { driveTabs, type DriveFolderEntry, type DriveItem, type DriveListing, type DriveTab } from '@/lib/drive';
import { fileKind, relativeWhen, type FileKind } from '@/components/inicio/drive-recents';

/**
 * The Drive screen's rules, kept free of React so they can be tested on their own: which tab an
 * address names, where a tab or folder leads, and the one muted line under each folder and item.
 */

export const DRIVE_PATH = '/app/vault';

export const driveTabLabels: Record<DriveTab, string> = {
  'meu-drive': 'Cofre',
  casos: 'Casos',
  compartilhados: 'Compartilhados comigo',
  recentes: 'Recentes',
};

/** The tab an address names; anything unknown is Meu Drive. */
export function driveTabOf(value: string | null | undefined): DriveTab {
  return (driveTabs as readonly string[]).includes(value ?? '') ? value as DriveTab : 'meu-drive';
}

/** Only Meu Drive opens folders: elsewhere a folder id is dropped. */
export function driveLocation(tab: string | null | undefined, folderId: string | null | undefined): { tab: DriveTab; folderId: string | null } {
  const chosen = driveTabOf(tab);
  return { tab: chosen, folderId: chosen === 'meu-drive' && folderId ? folderId : null };
}

/** A tab's or a folder's address. The Cofre tab (`meu-drive`) is the module itself, so its root has no parameter. */
export function driveScreenHref(tab: DriveTab, folderId: string | null = null): string {
  const params = new URLSearchParams();
  if (tab !== 'meu-drive') params.set('tab', tab);
  else if (folderId) params.set('folderId', folderId);
  return params.size ? `${DRIVE_PATH}?${params}` : DRIVE_PATH;
}

/** What the screen reads from `GET /api/drive`; a `cursor` asks for the page after it. */
export function driveApiHref(tab: DriveTab, folderId: string | null, cursor: string | null = null): string {
  const params = new URLSearchParams({ tab });
  if (tab === 'meu-drive' && folderId) params.set('folderId', folderId);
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

/** A Lume document is drawn as a sheet; a file by its type, from its name or else its media type. */
export function driveItemKind(item: DriveItem): 'lume' | FileKind {
  if (item.kind !== 'file') return 'lume';
  const byName = fileKind(item.title);
  if (byName !== 'file' || !item.mediaType) return byName;
  if (item.mediaType === 'application/pdf') return 'pdf';
  if (item.mediaType.startsWith('image/')) return 'image';
  if (item.mediaType.includes('spreadsheet') || item.mediaType === 'text/csv') return 'sheet';
  if (item.mediaType.includes('wordprocessing') || item.mediaType === 'text/plain') return 'doc';
  return 'file';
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
 * case), "Meu Drive" for the person's own, and "Recebido em Mensagens" for a file someone sent from
 * their own Library, which is not this person's Drive.
 */
export function itemPlace(item: DriveItem, tab: DriveTab): string {
  if (item.place === 'case') return item.caseName ? `Caso · ${item.caseName}` : 'Caso';
  return tab === 'compartilhados' ? 'Recebido em Mensagens' : 'Cofre';
}

const kindLabels: Record<'lume' | FileKind, string> = { lume: 'Documento', pdf: 'PDF', doc: 'Texto', sheet: 'Planilha', image: 'Imagem', file: 'Arquivo' };

/**
 * A card's line: when it changed, then who reads it ("há 2 h · só você"). Where items mix, the place
 * leads, so a narrow card cuts the time rather than the case ("Caso · Silva · há 2 h").
 */
export function itemCardMeta(item: DriveItem, now: Date | null, tab?: DriveTab): string {
  const place = tab && showsItemPlace(tab) ? itemPlace(item, tab) : '';
  return [place, now ? relativeWhen(item.updatedAt, now) : '', itemNote(item)].filter(Boolean).join(' · ');
}

/**
 * A row's line, its date sitting at the row's end: what it is, then who reads it ("Documento · só
 * você"). Where items mix, the place takes the type's spot, which the row's icon already shows
 * ("Caso · Silva · nota do caso", "Meu Drive · só você").
 */
export function itemRowDetail(item: DriveItem, tab?: DriveTab): string {
  const lead = tab && showsItemPlace(tab) ? itemPlace(item, tab) : kindLabels[driveItemKind(item)];
  return [lead, itemNote(item)].filter(Boolean).join(' · ');
}

/**
 * Only a Library file of Meu Drive and the person's own Lume document change folders. A file in
 * Recentes may belong to a case, and the listing does not say which, so it moves only from Meu Drive.
 */
export function canMoveItem(item: DriveItem, tab: DriveTab): item is DriveItem & { kind: 'file' | 'lume-document' } {
  if (item.kind === 'lume-document') return tab !== 'compartilhados';
  return item.kind === 'file' && tab === 'meu-drive';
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
  if (tab === 'meu-drive') return folderId ? 'Esta pasta está vazia.' : 'Seu Drive está vazio. Crie uma pasta ou envie arquivos.';
  if (tab === 'casos') return 'Nenhum caso ainda. Crie o primeiro em Novo.';
  if (tab === 'compartilhados') return 'Nada foi compartilhado com você ainda.';
  return 'Nenhum arquivo recente.';
}
