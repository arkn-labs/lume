import { FileDocIcon, FileIcon, FileImageIcon, FilePdfIcon, FileXlsIcon, type AppIcon } from '@/components/ui/icons';
import type { FileKind } from '@/components/inicio/drive-recents';

export const FILE_ICONS: Record<FileKind, AppIcon> = { pdf: FilePdfIcon, doc: FileDocIcon, sheet: FileXlsIcon, image: FileImageIcon, file: FileIcon };

/**
 * The 4:5 thumbnail of a Drive card, on `muted` with no border: a paper sheet with the title in Lora
 * for a document (a Lume document or a note), the type's glyph for a file.
 */
export function FileThumbnail({ kind, title }: { kind: 'lume' | FileKind; title: string }) {
  if (kind === 'lume') return (
    <span aria-hidden="true" className="flex aspect-[4/5] w-full items-end justify-center overflow-hidden rounded-lg bg-muted px-[14%] pt-[14%]">
      <span className="flex h-full w-full flex-col gap-1.5 rounded-t-sm bg-card px-2.5 pt-3 shadow-[0_0_0_1px_var(--border)]">
        <span className="line-clamp-3 font-heading text-[11px] leading-tight text-foreground">{title}</span>
        <span className="mt-1 h-[3px] w-full rounded-full bg-muted" />
        <span className="h-[3px] w-full rounded-full bg-muted" />
        <span className="h-[3px] w-4/5 rounded-full bg-muted" />
        <span className="h-[3px] w-full rounded-full bg-muted" />
        <span className="h-[3px] w-3/5 rounded-full bg-muted" />
      </span>
    </span>
  );
  const Icon = FILE_ICONS[kind];
  return <span aria-hidden="true" className="grid aspect-[4/5] w-full place-items-center rounded-lg bg-muted"><Icon className="size-8 text-muted-foreground" /></span>;
}
