import { FileAudioIcon, FileDocIcon, FileIcon, FileImageIcon, FilePdfIcon, FilePptIcon, FileTextIcon, FileVideoIcon, FileXlsIcon, type AppIcon } from '@/components/ui/icons';
import type { FileKind } from '@/components/inicio/drive-recents';
import { cn } from '@/lib/utils';

export const FILE_ICONS: Record<FileKind, AppIcon> = {
  pdf: FilePdfIcon, doc: FileDocIcon, sheet: FileXlsIcon, slides: FilePptIcon, image: FileImageIcon, audio: FileAudioIcon, video: FileVideoIcon, file: FileIcon,
};

/**
 * The color of a file's type (DESIGN.md, "Meaningful color"): the glyph in the type's mark on the
 * type's tint. PDF red, spreadsheets green, Word blue, presentations orange, images violet, audio and
 * video teal; anything else stays neutral. The glyph names the type too, so color is never alone.
 */
export const FILE_TONES: Record<FileKind, { tile: string; glyph: string }> = {
  pdf: { tile: 'bg-file-pdf-soft', glyph: 'text-file-pdf' },
  doc: { tile: 'bg-file-doc-soft', glyph: 'text-file-doc' },
  sheet: { tile: 'bg-file-sheet-soft', glyph: 'text-file-sheet' },
  slides: { tile: 'bg-file-slides-soft', glyph: 'text-file-slides' },
  image: { tile: 'bg-file-image-soft', glyph: 'text-file-image' },
  audio: { tile: 'bg-file-media-soft', glyph: 'text-file-media' },
  video: { tile: 'bg-file-media-soft', glyph: 'text-file-media' },
  file: { tile: 'bg-muted', glyph: 'text-muted-foreground' },
};

/**
 * The 4:5 thumbnail of a Drive card, with no border: a paper sheet with the title in Lora on `muted`
 * for a document (a Lume document or a note), the type's glyph on the type's tint for a file.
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
  const tone = FILE_TONES[kind];
  return <span aria-hidden="true" className={cn('grid aspect-[4/5] w-full place-items-center rounded-lg', tone.tile)}><Icon className={cn('size-9', tone.glyph)} /></span>;
}

/**
 * A file's type as a small tile at the start of a row: 32px, 7px corners, the glyph at 18px in the
 * type's mark on its tint. A Justisia document is a written sheet on `muted`, as on its card.
 */
export function FileTypeTile({ kind, className }: { kind: 'lume' | FileKind; className?: string }) {
  const Icon = kind === 'lume' ? FileTextIcon : FILE_ICONS[kind];
  const tone = kind === 'lume' ? { tile: 'bg-muted', glyph: 'text-foreground' } : FILE_TONES[kind];
  return <span aria-hidden="true" className={cn('grid size-8 shrink-0 place-items-center rounded-[7px]', tone.tile, className)}><Icon className={cn('size-[18px]', tone.glyph)} /></span>;
}
