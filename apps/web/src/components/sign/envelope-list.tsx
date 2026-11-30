'use client';
import Link from 'next/link';
import { StatusText, type StatusTone } from '@/components/canvas/canvas-controls';
import { FilePdfIcon } from '@/components/ui/icons';
import { envelopeHref } from '@k5/contracts/office-routes';
import { cn } from '@/lib/utils';
import { dateTime, deadlineWords, envelopeState, envelopeUrl, stateWords, type EnvelopeSummary } from './office-envelope';

/*
 * One signature envelope as a row of the client's "Documentos" and of the case's "Com o cliente":
 * the first page, the title, the state in color with its mark, how many signed and the deadline.
 * The row opens the envelope: its editor while a draft, the follow-up after.
 */

const waiting = (status: EnvelopeSummary['status']) => status === 'sent' || status === 'in_progress';
const markTone: Record<StatusTone, string> = { success: 'bg-success', warning: 'bg-warning', danger: 'bg-destructive', lume: 'bg-brand', muted: 'bg-border-strong' };

/** What the row says under the title: the progress while it waits, otherwise when it ended. */
export function envelopeProgress(envelope: EnvelopeSummary): string {
  const progress = envelope.progress;
  if (envelope.status === 'draft') return `Criado em ${dateTime(envelope.createdAt)}`;
  if (envelope.status === 'completed' && envelope.completedAt) return `Concluído em ${dateTime(envelope.completedAt)}`;
  if (envelope.status === 'voided' && envelope.voidedAt) return `Cancelado em ${dateTime(envelope.voidedAt)}`;
  if (!progress) return envelope.sentAt ? `Enviado em ${dateTime(envelope.sentAt)}` : '';
  const signed = `${progress.signed} de ${progress.signers} ${progress.signers === 1 ? 'assinou' : 'assinaram'}`;
  return progress.declined ? `${signed}, ${progress.declined} recusou` : signed;
}

/** Envelopes that still need someone: waiting on signers, or a seal that failed. */
export const envelopeNeedsSomeone = (envelope: EnvelopeSummary) =>
  waiting(envelope.status) || envelopeState(envelope.status, envelope.finalization) === 'failed';

export function EnvelopeRow({ envelope, compact = false, suffix }: { envelope: EnvelopeSummary; compact?: boolean; suffix?: string }) {
  const state = envelopeState(envelope.status, envelope.finalization);
  const words = stateWords[state];
  const deadline = waiting(envelope.status) ? deadlineWords(envelope.expiresAt) : null;
  const progress = envelope.progress;
  const detail = envelopeProgress(envelope);
  const label = [envelope.title, words.text, detail, deadline?.text, suffix].filter(Boolean).join(', ');
  return <li className={cn('relative -mx-2 flex min-w-0 items-center rounded-md px-2 transition-colors duration-150 ease-(--ease) hover:bg-accent',
    compact ? 'min-h-11 gap-2.5 py-1' : 'min-h-[68px] gap-3.5 py-2')}>
    {compact ? <FilePdfIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      : <span aria-hidden="true" className="grid h-12 w-9 shrink-0 place-items-center overflow-hidden rounded-[3px] bg-card shadow-(--shadow-float)">
        {envelope.thumbnailAvailable
          // A small JPEG of page one, served behind the session; nothing for next/image to do.
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={envelopeUrl(envelope.id, '/downloads/thumbnail')} alt="" loading="lazy" className="size-full bg-white object-cover object-top" />
          : <FilePdfIcon className="size-4 text-muted-foreground" />}
      </span>}
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <Link href={envelopeHref(envelope.clientId, envelope.id)} aria-label={label}
        className={cn('truncate outline-none after:absolute after:inset-0 focus-visible:after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring', compact ? 'text-[13.5px]' : 'text-[14.5px] font-medium')}>
        {envelope.title}
      </Link>
      <span className={cn('flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5', compact ? 'text-[12.5px]' : 'text-[13px]')}>
        <span className="flex shrink-0 items-center gap-1.5">
          {!compact && <span aria-hidden="true" className={cn('size-2 rounded-full', markTone[words.tone])} />}
          <StatusText tone={words.tone} className="font-medium">{words.text}</StatusText>
        </span>
        <span className="truncate text-muted-foreground tabular-nums">{detail}{suffix ? `, ${suffix}` : ''}</span>
        {deadline && <StatusText tone={deadline.tone} className="shrink-0">{deadline.text}</StatusText>}
      </span>
    </span>
    {!compact && progress && progress.signers > 0 && envelope.status !== 'draft' && <span aria-hidden="true" className="hidden shrink-0 items-center gap-1 sm:flex">
      {Array.from({ length: Math.min(progress.signers, 8) }, (_, index) => <span key={index}
        className={cn('h-1.5 w-4 rounded-full', index < progress.signed ? 'bg-success' : index < progress.signed + progress.declined ? 'bg-destructive' : 'bg-muted')} />)}
    </span>}
  </li>;
}
