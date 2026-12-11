import { localDate } from '@/lib/calendar-days';
import { dayOf } from './today';

export type FileKind = 'pdf' | 'doc' | 'sheet' | 'slides' | 'image' | 'audio' | 'video' | 'file';

const EXTENSIONS: Record<string, FileKind> = {
  pdf: 'pdf', doc: 'doc', docx: 'doc', odt: 'doc', rtf: 'doc', txt: 'doc', md: 'doc',
  xls: 'sheet', xlsx: 'sheet', ods: 'sheet', csv: 'sheet',
  ppt: 'slides', pptx: 'slides', odp: 'slides',
  png: 'image', jpg: 'image', jpeg: 'image', webp: 'image', gif: 'image', heic: 'image',
  mp3: 'audio', wav: 'audio', m4a: 'audio', ogg: 'audio', opus: 'audio', aac: 'audio',
  mp4: 'video', mov: 'video', webm: 'video', avi: 'video', mkv: 'video',
};

export function fileKind(name: string): FileKind {
  const extension = /\.([a-z0-9]+)$/i.exec(name.trim())?.[1]?.toLowerCase() ?? '';
  return EXTENSIONS[extension] ?? 'file';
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
