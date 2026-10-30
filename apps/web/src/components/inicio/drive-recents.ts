import { localDate } from '@/lib/calendar-days';
import { dayOf } from './today';

/** A Lume document of the person, as `/api/artifacts` lists it (always theirs alone). */
export type RecentArtifact = { id: string; title: string; kind: 'draft' | 'chronology' | 'document' | 'page'; updatedAt: string };
/** A Cofre file the person can see, as `/api/vault/documents` lists it. */
export type RecentFile = { id: string; name: string; caseName: string | null; createdAt: string };

export type FileKind = 'pdf' | 'doc' | 'sheet' | 'image' | 'file';

/** One card of "Recentes no Cofre": a Lume document drawn as a sheet, or a file with its type's glyph. */
export type DriveItem = {
  key: string;
  title: string;
  href: string;
  at: string;
  /** `lume` draws the paper sheet; the rest draw their type's glyph. */
  kind: 'lume' | FileKind;
  /** A Lume document is the person's alone until they publish it. */
  private: boolean;
};

export const DRIVE_CARDS = 6;

const EXTENSIONS: Record<string, FileKind> = {
  pdf: 'pdf', doc: 'doc', docx: 'doc', odt: 'doc', rtf: 'doc', txt: 'doc', md: 'doc',
  xls: 'sheet', xlsx: 'sheet', ods: 'sheet', csv: 'sheet',
  png: 'image', jpg: 'image', jpeg: 'image', webp: 'image', gif: 'image', heic: 'image',
};

export function fileKind(name: string): FileKind {
  const extension = /\.([a-z0-9]+)$/i.exec(name.trim())?.[1]?.toLowerCase() ?? '';
  return EXTENSIONS[extension] ?? 'file';
}

/** The person's newest Lume documents and Cofre files together, newest first. */
export function driveRecents(artifacts: readonly RecentArtifact[], files: readonly RecentFile[], max = DRIVE_CARDS): DriveItem[] {
  const items: DriveItem[] = [
    ...artifacts.map((item) => ({ key: `artifact:${item.id}`, title: item.title || 'Documento sem título', href: `/app/documents/${encodeURIComponent(item.id)}`, at: item.updatedAt, kind: 'lume' as const, private: true })),
    ...files.map((item) => ({ key: `file:${item.id}`, title: item.name, href: `/app/vault/files/${encodeURIComponent(item.id)}`, at: item.createdAt, kind: fileKind(item.name), private: false })),
  ];
  return items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.key.localeCompare(b.key)).slice(0, max);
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
  const date = localDate(instant);
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

/**
 * "Bom dia" until noon, "Boa tarde" until six, "Boa noite" after (and before five in the morning).
 * The hour is the runtime's own, or the one in `timeZone` when the server guesses the person's.
 */
export function greeting(now: Date, timeZone?: string): string {
  const hour = timeZone
    ? Number(new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(now))
    : now.getHours();
  if (hour >= 5 && hour < 12) return 'Bom dia';
  if (hour >= 12 && hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? '';
