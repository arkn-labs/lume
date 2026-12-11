'use client';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { CheckCircleIcon, CircleNotchIcon, ClockIcon, DownloadSimpleIcon, HourglassIcon, MinusCircleIcon, ShieldCheckIcon, WarningCircleIcon, XIcon, type AppIcon } from '@/components/ui/icons';
import { cn } from '@/lib/utils';

/*
 * What the signer sees after acting, and when the link no longer opens the document. One mark,
 * one heading in the state's color, at most one sentence, and the next thing to do.
 */

type Step = { label: string; on: boolean; tone: 'done' | 'wait' };

/** Enviado, Assinado, Selado: the same line of marks the portal draws for every envelope. */
export function EnvelopeTrack({ signed, sealed, sealing = false }: { signed: boolean; sealed: boolean; sealing?: boolean }) {
  const steps: Step[] = [
    { label: 'Enviado', on: true, tone: 'done' },
    { label: 'Assinado', on: signed, tone: 'done' },
    { label: sealing && !sealed ? 'Selando' : 'Selado', on: sealed, tone: sealed ? 'done' : 'wait' },
  ];
  const summary = sealed ? 'Enviado, assinado e selado' : sealing ? 'Assinado, selando o documento'
    : signed ? 'Assinado, falta a assinatura de outras pessoas' : 'Enviado, falta assinar';
  return <ol aria-label={summary} className="flex max-w-md items-center">
    {steps.map((step, index) => {
      const waiting = !step.on && sealing && index === 2;
      return <li key={step.label} aria-hidden="true" className="flex min-w-0 flex-1 items-center gap-2 last:flex-none">
        <span className="flex flex-col items-start gap-1.5">
          <span className={cn('size-2.5 rounded-full', step.on ? (sealed ? 'bg-success' : 'bg-foreground') : waiting ? 'bg-warning motion-safe:animate-pulse' : 'border border-muted-foreground/50')} />
          <span className={cn('text-[12.5px]', step.on ? (sealed ? 'text-success-ink' : 'text-foreground') : waiting ? 'font-medium text-warning-ink' : 'text-muted-foreground')}>{step.label}</span>
        </span>
        {index < 2 && <span className={cn('mb-5 h-px flex-1', steps[index + 1].on ? 'bg-foreground/60' : 'bg-border')} />}
      </li>;
    })}
  </ol>;
}

export type SignedState = 'waiting-others' | 'sealing' | 'sealed';

export function signedState(status: string): SignedState {
  return status === 'completed' ? 'sealed' : status === 'finalizing' ? 'sealing' : 'waiting-others';
}

const signedCopy: Record<SignedState, { line: string; tone: string; icon: AppIcon }> = {
  'waiting-others': { line: 'Falta a assinatura de outras pessoas. Depois, a Justisia sela o PDF.', tone: 'text-warning-ink', icon: HourglassIcon },
  sealing: { line: 'Estamos selando o documento. Leva alguns minutos.', tone: 'text-warning-ink', icon: CircleNotchIcon },
  sealed: { line: 'O PDF está selado. Qualquer alteração no arquivo aparece na conferência.', tone: 'text-success-ink', icon: ShieldCheckIcon },
};

/**
 * The signature is recorded. `downloads` come with the portal once the envelope is sealed; a signer
 * by link gets them by e-mail instead (`emailNote`).
 */
export function SignedScreen({ title, state, signedAt, downloads, emailNote, headingRef, children }: {
  title: string; state: SignedState; signedAt?: string | null;
  downloads?: { signed: string; certificate: string } | null; emailNote?: boolean;
  headingRef?: React.Ref<HTMLHeadingElement>; children?: React.ReactNode;
}) {
  const copy = signedCopy[state];
  const Icon = copy.icon;
  const sealed = state === 'sealed';
  return <div className="grid min-w-0 gap-8" aria-labelledby="signed-title">
    <div className="grid gap-3">
      <CheckCircleIcon className="size-11 text-success" weight="fill" />
      <h2 id="signed-title" ref={headingRef} tabIndex={-1} className="text-[30px] leading-tight font-normal tracking-[-0.02em] text-success-ink outline-none md:text-[36px]">
        {sealed ? 'Documento assinado e selado' : 'Documento assinado'}
      </h2>
      <p className="[overflow-wrap:anywhere] text-[17px]">{title}</p>
      {signedAt && <p className="text-[14px] text-muted-foreground tabular-nums">{new Date(signedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</p>}
    </div>
    <EnvelopeTrack signed sealed={sealed} sealing={state === 'sealing'} />
    <p role="status" className={cn('flex max-w-[56ch] items-start gap-2.5 text-[15px] leading-relaxed', copy.tone)}>
      <Icon aria-hidden="true" className={cn('mt-0.5 size-5 shrink-0', state === 'sealing' && 'motion-safe:animate-spin')} />{copy.line}
    </p>
    {sealed && downloads && <div className="flex flex-wrap gap-3">
      <Button asChild className="min-h-11 rounded-full"><a href={downloads.signed} download><DownloadSimpleIcon className="size-4" />PDF assinado</a></Button>
      <Button asChild variant="outline" className="min-h-11 rounded-full"><a href={downloads.certificate} download><DownloadSimpleIcon className="size-4" />Certificado</a></Button>
    </div>}
    {emailNote && !sealed && <p className="max-w-[56ch] text-[15px] leading-relaxed text-muted-foreground">Quando o PDF estiver selado, você recebe por e-mail o link para baixar o documento e o certificado.</p>}
    {children}
    {/* Before the seal there is no PDF to check, and a lone link here reads as the way to the document. */}
    {sealed && <Link href="/verify" className="inline-flex min-h-11 w-fit items-center gap-2 text-[14px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
      <ShieldCheckIcon className="size-4" />Verificar a autenticidade de um PDF
    </Link>}
  </div>;
}

export type ClosedKind = 'declined' | 'expired' | 'voided' | 'closed' | 'not-found' | 'waiting-turn' | 'missing-link';

const closedCopy: Record<ClosedKind, { title: string; line: string; icon: AppIcon; tone: string }> = {
  declined: { title: 'Assinatura recusada', line: 'O documento foi encerrado e o escritório recebeu o motivo.', icon: XIcon, tone: 'text-destructive' },
  expired: { title: 'Prazo encerrado', line: 'O prazo para assinar terminou. Peça um novo envio ao escritório.', icon: ClockIcon, tone: 'text-destructive' },
  voided: { title: 'Envio cancelado', line: 'O escritório cancelou este documento. Nada mais precisa ser feito.', icon: MinusCircleIcon, tone: 'text-muted-foreground' },
  closed: { title: 'Link encerrado', line: 'Este link de assinatura não está mais aberto.', icon: MinusCircleIcon, tone: 'text-muted-foreground' },
  'not-found': { title: 'Link inválido', line: 'Este link não abre um documento. Confira se abriu o link inteiro do e-mail.', icon: WarningCircleIcon, tone: 'text-destructive' },
  'waiting-turn': { title: 'Ainda não é a sua vez', line: 'Outra pessoa assina antes. Você recebe um e-mail quando chegar a sua vez.', icon: HourglassIcon, tone: 'text-warning-ink' },
  'missing-link': { title: 'Abra o link do e-mail', line: 'Esta página abre pelo link que a Justisia enviou por e-mail.', icon: WarningCircleIcon, tone: 'text-warning-ink' },
};

export function ClosedScreen({ kind, title, headingRef, children }: { kind: ClosedKind; title?: string; headingRef?: React.Ref<HTMLHeadingElement>; children?: React.ReactNode }) {
  const copy = closedCopy[kind];
  const Icon = copy.icon;
  return <div className="grid min-w-0 justify-items-start gap-4">
    <Icon aria-hidden="true" className={cn('size-10', copy.tone)} />
    <h2 ref={headingRef} tabIndex={-1} className={cn('text-[28px] leading-tight font-normal tracking-[-0.02em] outline-none md:text-[32px]', copy.tone === 'text-muted-foreground' ? 'text-foreground' : copy.tone)}>{copy.title}</h2>
    {title && <p className="[overflow-wrap:anywhere] text-[17px]">{title}</p>}
    <p className="max-w-[52ch] text-[15px] leading-relaxed text-muted-foreground">{copy.line}</p>
    {children}
  </div>;
}

/** Shapes of what is coming, in static blocks. */
export function SignLoading({ label = 'Carregando o documento' }: { label?: string }) {
  return <div role="status" aria-label={label} className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
    <div aria-hidden="true" className="aspect-[1/1.2] w-full rounded-[18px] bg-muted" />
    <div aria-hidden="true" className="grid content-start gap-3 max-lg:-order-1">
      <div className="h-8 w-3/4 rounded-md bg-muted" /><div className="h-4 w-32 rounded-md bg-muted" /><div className="mt-4 h-2 w-full rounded-full bg-muted" />
    </div>
  </div>;
}

export function SignFailure({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <div role="alert" className="grid justify-items-start gap-4 py-6">
    <p className="flex items-start gap-2 text-[16px]"><WarningCircleIcon className="mt-1 size-4 shrink-0 text-destructive" />{message}</p>
    <Button variant="outline" className="min-h-11 rounded-full" onClick={onRetry}>Tentar novamente</Button>
  </div>;
}
