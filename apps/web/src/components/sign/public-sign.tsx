'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { AuthShell } from '@/components/auth-shell';
import { TurnstileWidget } from '@/components/turnstile-widget';
import { Button } from '@/components/ui/button';
import { EnvelopeSimpleIcon, WarningCircleIcon } from '@/components/ui/icons';
import { cn } from '@/lib/utils';
import type { FieldAnswer, SignActionResult, SignerAction } from './fields';
import { PaperFrame } from './paper-frame';
import { breakable, ClosedScreen, SignedScreen, SignFailure, SignLoading, signedState, type ClosedKind } from './sign-outcome';
import { jsonInit, signJsonCall, SignRequestError, signSourceCall } from './sign-api';
import { deadlineLabel, SigningRoom } from './signing-room';

/*
 * `/sign#<token>`: the page for a signer outside the portal. The token lives in the fragment, which
 * the browser never sends; the page reads it once, removes it from the address and history entry,
 * and keeps it in this tab's sessionStorage so a reload still works. Every call carries it in the
 * `X-Signum-Sign-Token` header. A six-digit code sent to the signer's e-mail opens a 30-minute
 * session (an HttpOnly cookie on `/api/sign/public`); only then do the document and the fields load.
 */

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const STORAGE_KEY = 'signum:sign-token';
const RESEND_SECONDS = 60;
/** The page's `h1`; each screen's own heading (the document, the verdict) follows as `h2`. */
const PAGE_TITLE = 'Assinar documento';

const fieldDto = z.object({
  id: z.string(), type: z.enum(['signature', 'initials', 'date', 'text', 'number', 'dropdown', 'checkbox', 'radio', 'name', 'cpf_cnpj', 'oab']),
  page: z.number(), x: z.number(), y: z.number(), width: z.number(), height: z.number(), required: z.boolean(),
  value: z.string().nullable(), checked: z.boolean().nullable(), inputMethod: z.enum(['typed', 'drawn']).nullable(),
});
/** `getPublicSignEnvelope` (`src/lib/sign/public.ts`): the open envelope, or only its closing state. */
const publicEnvelope = z.object({
  status: z.string(), canSign: z.boolean(), signerStatus: z.string().optional(), verified: z.boolean().optional(),
  title: z.string().optional(), officeName: z.string().optional(), signerName: z.string().optional(), expiresAt: z.string().nullable().optional(),
  consent: z.string().optional(), fields: z.array(fieldDto).optional(),
});
type PublicEnvelope = z.infer<typeof publicEnvelope>;
const actionResult = z.object({ id: z.string(), status: z.string(), signerStatus: z.string() });

type Phase =
  | { kind: 'boot' } | { kind: 'missing' } | { kind: 'loading' } | { kind: 'failed'; message: string }
  | { kind: 'envelope'; envelope: PublicEnvelope } | { kind: 'done'; result: SignActionResult; title: string; signedAt: string };

function readToken() {
  const fragment = window.location.hash.slice(1);
  let token: string | null = null;
  if (fragment) {
    // The link's secret leaves the address bar and this history entry before anything else runs.
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}`);
    if (TOKEN.test(fragment)) token = fragment;
  }
  try {
    if (token) window.sessionStorage.setItem(STORAGE_KEY, token);
    else if (!fragment) token = window.sessionStorage.getItem(STORAGE_KEY);
  } catch { /* private mode without storage: the token stays in memory for this page */ }
  return token && TOKEN.test(token) ? token : null;
}

function closedKind(envelope: PublicEnvelope): ClosedKind | 'signed' | null {
  const { status, canSign, signerStatus } = envelope;
  if (status === 'completed' || status === 'finalizing') return 'signed';
  if (status === 'declined') return 'declined';
  if (status === 'expired') return 'expired';
  if (status === 'voided') return 'voided';
  if (status !== 'sent' && status !== 'in_progress') return 'closed';
  if (!canSign) return signerStatus === 'signed' ? 'signed' : signerStatus === 'declined' ? 'declined' : 'waiting-turn';
  return null;
}

/** Send the code, then type it: one card on the sky, as the other access screens. */
function CodeStep({ envelope, call, siteKey, notice, onVerified }: {
  envelope: PublicEnvelope; call: (path: string, init?: RequestInit) => Promise<unknown>; siteKey?: string; notice: string; onVerified: () => void;
}) {
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [pending, setPending] = useState<'send' | 'verify' | null>(null);
  const [error, setError] = useState('');
  const [info, setInfo] = useState(notice);
  const [challenge, setChallenge] = useState('');
  const [resetKey, setResetKey] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const deadline = deadlineLabel(envelope.expiresAt ?? null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown(value => value - 1), 1_000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);
  useEffect(() => { if (sent) input.current?.focus(); }, [sent]);

  async function send() {
    if (pending || cooldown > 0) return;
    setPending('send'); setError(''); setInfo('');
    try {
      await call('/api/sign/public/code', jsonInit({ turnstileToken: challenge || undefined }));
      setSent(true); setCode(''); setCooldown(RESEND_SECONDS);
      setInfo('Código enviado. Confira a caixa de entrada e o spam.');
    } catch (cause) {
      if (cause instanceof SignRequestError && cause.code === 'SIGN_RATE_LIMITED') { setSent(true); setCooldown(RESEND_SECONDS); }
      setError(cause instanceof Error ? cause.message : 'Não foi possível enviar o código.');
    } finally {
      setPending(null);
      // A Turnstile token works once; the next send asks for a fresh one.
      if (siteKey) setResetKey(value => value + 1);
    }
  }

  async function verify(value: string) {
    if (pending || value.length !== 6) return;
    setPending('verify'); setError(''); setInfo('');
    try { await call('/api/sign/public/code/verify', jsonInit({ code: value })); onVerified(); }
    catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível conferir o código.');
      setCode(''); input.current?.focus();
    } finally { setPending(null); }
  }

  const officeName = envelope.officeName ?? 'O escritório';
  return <AuthShell title={<>{officeName} pediu a sua assinatura</>}
    footer={<p className="flex items-start gap-2 text-[14px]"><EnvelopeSimpleIcon className="mt-0.5 size-4 shrink-0" />O código vai para o e-mail que recebeu este link.</p>}>
    <div className="grid gap-5">
      <div className="grid gap-1.5">
        <p className="[overflow-wrap:anywhere] text-[18px] leading-snug tracking-[-0.01em]">{breakable(envelope.title ?? '')}</p>
        {deadline && <p className={cn('text-[13.5px]', deadline.tone)}>{deadline.text}</p>}
      </div>
      {!sent ? <div className="grid gap-4">
        {siteKey && <TurnstileWidget siteKey={siteKey} action="sign-code" resetKey={resetKey} onToken={setChallenge} onError={setError} />}
        <Button size="lg" className="w-full" onClick={() => void send()} disabled={Boolean(pending) || (Boolean(siteKey) && !challenge)}>
          {pending === 'send' ? 'Enviando…' : siteKey && !challenge ? 'Verificando…' : 'Enviar código'}
        </Button>
      </div>
        : <form className="grid gap-4" onSubmit={event => { event.preventDefault(); void verify(code); }} noValidate>
          <label htmlFor="sign-code" className="text-[14px] text-muted-foreground">Digite os 6 números do e-mail</label>
          <input ref={input} id="sign-code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*"
            aria-invalid={Boolean(error) || undefined} aria-describedby={error ? 'sign-code-error' : undefined} disabled={pending === 'verify'}
            className="h-14 w-full rounded-full border border-input bg-background px-5 text-center font-mono text-[26px] tracking-[0.5em] tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            value={code}
            onChange={event => {
              const value = event.target.value.replace(/\D/g, '').slice(0, 6);
              setCode(value); setError('');
              if (value.length === 6) void verify(value);
            }} />
          <Button type="submit" size="lg" className="w-full" disabled={code.length !== 6 || Boolean(pending)}>{pending === 'verify' ? 'Conferindo…' : 'Continuar'}</Button>
          {siteKey && cooldown <= 0 && <TurnstileWidget siteKey={siteKey} action="sign-code" resetKey={resetKey} onToken={setChallenge} onError={setError} />}
          <Button type="button" variant="outline" size="lg" className="w-fit justify-self-center" onClick={() => void send()}
            disabled={cooldown > 0 || Boolean(pending) || (Boolean(siteKey) && !challenge)}>
            {cooldown > 0 ? <span className="tabular-nums">Reenviar em 0:{String(cooldown).padStart(2, '0')}</span> : pending === 'send' ? 'Enviando…' : 'Reenviar código'}
          </Button>
        </form>}
      {error && <p id="sign-code-error" role="alert" className="flex items-start gap-2 text-[13.5px] text-destructive"><WarningCircleIcon className="mt-0.5 size-4 shrink-0" />{error}</p>}
      {!error && info && <p role="status" className="text-[13.5px] text-success-ink">{info}</p>}
    </div>
  </AuthShell>;
}

export function PublicSign({ siteKey }: { siteKey?: string }) {
  const token = useRef<string | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'boot' });
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState('');
  // What was filled survives a new code check: the room remounts and starts from it.
  const [draft] = useState(() => new Map<string, FieldAnswer>());
  const heading = useRef<HTMLHeadingElement>(null);

  const call = useCallback((path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set('X-Signum-Sign-Token', token.current ?? '');
    return signJsonCall(path, { ...init, headers, credentials: 'same-origin', referrerPolicy: 'no-referrer' });
  }, []);

  useEffect(() => {
    if (phase.kind === 'boot') {
      token.current = readToken();
      if (!token.current) { setPhase({ kind: 'missing' }); return; }
    }
    if (!token.current) return;
    const controller = new AbortController();
    setPhase(current => current.kind === 'envelope' ? current : { kind: 'loading' });
    void call('/api/sign/public', { signal: controller.signal })
      .then(body => setPhase({ kind: 'envelope', envelope: publicEnvelope.parse(body) }))
      .catch(cause => {
        if (controller.signal.aborted) return;
        if (cause instanceof SignRequestError && cause.code === 'SIGN_ENVELOPE_NOT_FOUND') { setPhase({ kind: 'failed', message: 'not-found' }); return; }
        setPhase({ kind: 'failed', message: cause instanceof Error && !(cause instanceof z.ZodError) ? cause.message : 'Não foi possível abrir o documento.' });
      });
    return () => controller.abort();
  // `phase` is read only to leave the boot state.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision, call]);

  const reread = useCallback(() => setRevision(value => value + 1), []);
  const loadSource = useCallback(async (signal: AbortSignal) => {
    const headers = { 'X-Signum-Sign-Token': token.current ?? '' };
    return signSourceCall('/api/sign/public/source', { signal, headers, credentials: 'same-origin', referrerPolicy: 'no-referrer' });
  }, []);
  const act = useCallback(async (action: SignerAction) => actionResult.parse(await call('/api/sign/public/actions', jsonInit(action))), [call]);
  const onRefusal = useCallback((refusal: SignRequestError) => {
    if (refusal.code === 'SIGN_SESSION_REQUIRED') {
      setNotice('Sua sessão de 30 minutos terminou. O que você preencheu continua aqui; peça um novo código.');
      setPhase(current => current.kind === 'envelope' ? { kind: 'envelope', envelope: { ...current.envelope, verified: false } } : current);
      return true;
    }
    if (['SIGN_LINK_CLOSED', 'SIGN_ENVELOPE_EXPIRED', 'SIGN_ENVELOPE_STATE', 'SIGN_ENVELOPE_NOT_FOUND'].includes(refusal.code)) { reread(); return true; }
    return false;
  }, [reread]);

  useEffect(() => { if (phase.kind === 'done') heading.current?.focus(); }, [phase.kind]);
  // The seal finishes on the server a little after the last signature; the page follows it for ten minutes.
  const sealing = phase.kind === 'done' && phase.result.status === 'finalizing';
  useEffect(() => {
    if (!sealing) return;
    let ticks = 0;
    const timer = window.setInterval(() => {
      ticks += 1;
      if (ticks > 60) { window.clearInterval(timer); return; }
      if (document.visibilityState !== 'visible') return;
      void call('/api/sign/public').then(body => {
        const { status } = publicEnvelope.parse(body);
        if (status === 'finalizing') return;
        setPhase(current => current.kind === 'done' ? { ...current, result: { ...current.result, status } } : current);
      }).catch(() => undefined);
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [sealing, call]);

  if (phase.kind === 'boot' || (phase.kind === 'loading')) return <PaperFrame title={PAGE_TITLE}><SignLoading /></PaperFrame>;
  if (phase.kind === 'missing') return <PaperFrame title={PAGE_TITLE}><ClosedScreen kind="missing-link" /></PaperFrame>;
  if (phase.kind === 'failed') return <PaperFrame title={PAGE_TITLE}>{phase.message === 'not-found' ? <ClosedScreen kind="not-found" />
    : <SignFailure message={phase.message} onRetry={reread} />}</PaperFrame>;
  if (phase.kind === 'done') {
    const { result, title, signedAt } = phase;
    return <PaperFrame title={PAGE_TITLE}>{result.signerStatus === 'declined' ? <ClosedScreen kind="declined" title={title} headingRef={heading} />
      : <SignedScreen title={title} state={signedState(result.status)} signedAt={signedAt} emailNote headingRef={heading}>
        {result.status === 'completed' && <p className="max-w-[56ch] text-[15px] leading-relaxed text-muted-foreground">Enviamos por e-mail o link para baixar o PDF assinado e o certificado.</p>}
      </SignedScreen>}</PaperFrame>;
  }

  const { envelope } = phase;
  const closed = closedKind(envelope);
  if (closed === 'signed') return <PaperFrame title={PAGE_TITLE} officeName={envelope.officeName}>
    <SignedScreen title={envelope.title ?? 'Documento'} state={envelope.status === 'completed' ? 'sealed' : envelope.status === 'finalizing' ? 'sealing' : 'waiting-others'} emailNote={envelope.status !== 'completed'}>
      {envelope.status === 'completed' && <p className="max-w-[56ch] text-[15px] leading-relaxed text-muted-foreground">O link para baixar o PDF assinado e o certificado chegou por e-mail.</p>}
    </SignedScreen>
  </PaperFrame>;
  if (closed) return <PaperFrame title={PAGE_TITLE} officeName={envelope.officeName}><ClosedScreen kind={closed} title={envelope.title} /></PaperFrame>;

  if (!envelope.verified) return <CodeStep envelope={envelope} call={call} siteKey={siteKey} notice={notice}
    onVerified={() => { setNotice(''); reread(); }} />;

  // The office's name leads the room's own header, so the bar does not repeat it.
  return <PaperFrame title={PAGE_TITLE}>
    <SigningRoom title={envelope.title ?? 'Documento'} eyebrow={envelope.officeName} signerName={envelope.signerName ?? ''} fields={envelope.fields ?? []} consent={envelope.consent ?? ''}
      expiresAt={envelope.expiresAt ?? null} loadSource={loadSource} act={act} onRefusal={onRefusal} draft={draft}
      onResult={result => setPhase({ kind: 'done', result, title: envelope.title ?? 'Documento', signedAt: new Date().toISOString() })} />
  </PaperFrame>;
}
