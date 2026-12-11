'use client';
import { useId, useRef, useState } from 'react';
import { z } from 'zod';
import { TurnstileWidget } from '@/components/turnstile-widget';
import { Button } from '@/components/ui/button';
import { ArrowCounterClockwiseIcon, CircleNotchIcon, FilePdfIcon, MinusCircleIcon, QuestionIcon, ShieldCheckIcon, UploadSimpleIcon, WarningCircleIcon, type AppIcon } from '@/components/ui/icons';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { PaperFrame } from './paper-frame';
import { sha256Hex, signJsonCall, SignRequestError } from './sign-api';
import { breakable, Verdict, type VerdictTone } from './sign-outcome';

/*
 * `/verify`: anyone checks a PDF (up to 10 MiB, checked by the processor) or only its SHA-256
 * against the documents Justisia completed (`POST /api/sign/verify`). No session is asked: the page
 * and the route are public, rate-limited per address and behind Turnstile when it is configured.
 * The answer is one verdict in its state's color and words, then its evidence as a list of facts
 * in plain words, then the technical values (the signature's PAdES level and the SHA-256).
 */

const MAX_BYTES = 10 * 1024 * 1024;

const signatureDto = z.union([
  z.object({ valid: z.literal(false) }).passthrough(),
  z.object({ valid: z.literal(true), kind: z.enum(['signature', 'timestamp']), trusted: z.boolean(), qualified: z.boolean(), timestamped: z.boolean() }).passthrough(),
]);
const verificationDto = z.object({
  sha256: z.string(), registered: z.boolean(), title: z.string().optional(), completedAt: z.string().optional(),
  seal: z.object({ kind: z.string() }).optional(), intact: z.boolean().nullable(),
  signatures: z.array(signatureDto).nullable(), unsignedTailBytes: z.number().nullable(),
});
type Verification = z.infer<typeof verificationDto>;
type ValidSignature = Extract<z.infer<typeof signatureDto>, { valid: true }>;

type VerdictKind = 'registered' | 'intact-unregistered' | 'altered' | 'unsealed' | 'unconfirmed' | 'unknown';

/**
 * Every answer the page can give. A PDF is "intact" only when every signature in it verifies, at
 * least one is a signature (not only a time stamp) and nothing follows the last one; a SHA-256 alone
 * says only whether Justisia completed a PDF with exactly those bytes.
 */
const verdicts: Record<VerdictKind, { title: string; tone: VerdictTone; icon: AppIcon; filled?: boolean }> = {
  registered: { title: 'Íntegro e registrado', tone: 'success', icon: ShieldCheckIcon, filled: true },
  'intact-unregistered': { title: 'Íntegro, sem registro na Justisia', tone: 'warning', icon: ShieldCheckIcon },
  altered: { title: 'Alterado depois do selo', tone: 'danger', icon: WarningCircleIcon },
  unconfirmed: { title: 'O selo não confere', tone: 'danger', icon: WarningCircleIcon },
  unsealed: { title: 'Este PDF não tem selo', tone: 'warning', icon: MinusCircleIcon },
  unknown: { title: 'Sem registro', tone: 'muted', icon: QuestionIcon },
};

const when = (instant: string) => new Date(instant).toLocaleString('pt-BR', { dateStyle: 'long', timeStyle: 'short' });

/** One row of a list of facts: the term, then what it says, and under it, when the value is not plain, what it means. */
function Fact({ term, note, children }: { term: string; note?: React.ReactNode; children: React.ReactNode }) {
  return <div className="grid gap-1 border-b border-line py-3.5 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-6">
    <dt className="text-[14px] text-muted-foreground">{term}</dt>
    <dd className="grid min-w-0 gap-1 text-[15px]">
      <span className="min-w-0">{children}</span>
      {note && <span className="max-w-[56ch] text-[13.5px] leading-relaxed text-muted-foreground">{note}</span>}
    </dd>
  </div>;
}

function Result({ result, fileName, onReset }: { result: Verification; fileName: string | null; onReset: () => void }) {
  const signatures = result.signatures ?? [];
  const valid = signatures.filter(signature => signature.valid) as ValidSignature[];
  const invalid = signatures.filter(signature => !signature.valid).length;
  const seals = valid.filter(signature => signature.kind === 'signature');
  const stamped = valid.some(signature => signature.kind === 'timestamp' || signature.timestamped);
  const trusted = seals.some(signature => signature.trusted);
  const selfSigned = result.seal?.kind === 'self_signed' || (seals.length > 0 && !trusted);
  const tail = result.unsignedTailBytes ?? 0;

  const kind: VerdictKind = result.intact === null ? 'unknown'
    : result.intact ? (result.registered ? 'registered' : 'intact-unregistered')
    : seals.length > 0 ? 'altered'
    : invalid > 0 ? 'unconfirmed'
    : 'unsealed';
  const verdict = verdicts[kind];
  const line = {
    registered: fileName ? 'O arquivo não mudou depois do selo, e é um documento que a Justisia concluiu.' : 'Este SHA-256 é de um PDF que a Justisia selou. Um arquivo com este SHA-256 é idêntico ao selado.',
    'intact-unregistered': 'O selo confere e o arquivo não mudou depois dele, mas este PDF não é um documento concluído na Justisia.',
    altered: 'O arquivo mudou depois de selado, ou o selo não confere. Peça ao escritório uma cópia do PDF assinado.',
    unconfirmed: 'O PDF tem uma assinatura, mas ela não confere ou não pôde ser lida. Não dá para confirmar que o arquivo está íntegro.',
    unsealed: 'Não há assinatura digital no arquivo. Confira se enviou o PDF assinado, que chega pelo e-mail, e não o original.',
    unknown: 'Este SHA-256 não corresponde a um documento concluído na Justisia.',
  }[kind];

  return <div className="grid min-w-0 gap-10">
    <Verdict tone={verdict.tone} icon={verdict.icon} filled={verdict.filled} id="verify-verdict" title={verdict.title}>
      <p className="max-w-[56ch] text-[16px] leading-relaxed text-muted-foreground">{line}</p>
    </Verdict>

    <section aria-labelledby="verify-facts" className="grid min-w-0 gap-3">
      <h3 id="verify-facts" className="text-[17px] font-normal tracking-[-0.01em]">O que a conferência mostrou</h3>
      <dl className="grid border-t border-line">
        {fileName && <Fact term="Arquivo"><span className="flex min-w-0 items-start gap-2"><FilePdfIcon aria-hidden="true" className="mt-[3px] size-4 shrink-0 text-muted-foreground" /><span className="min-w-0 [overflow-wrap:anywhere]">{breakable(fileName)}</span></span></Fact>}
        <Fact term="Registro na Justisia">
          {result.registered ? <span className="font-medium text-success-ink">Documento concluído na Justisia</span>
            : <span className="text-muted-foreground">{fileName ? 'Nenhum documento concluído com este arquivo' : 'Nenhum documento concluído com este SHA-256'}</span>}
        </Fact>
        {result.registered && result.title && <Fact term="Documento"><span className="[overflow-wrap:anywhere]">{breakable(result.title)}</span></Fact>}
        {result.registered && result.completedAt && <Fact term="Concluído em"><span className="tabular-nums">{when(result.completedAt)}</span></Fact>}
        {result.signatures && <Fact term="Assinatura digital">
          {seals.length || invalid ? <span className="grid gap-1">
            {seals.length > 0 && <span className="font-medium text-success-ink">{seals.length === 1 ? 'Selo íntegro' : `${seals.length} selos íntegros`}</span>}
            {invalid > 0 && <span className="font-medium text-destructive">{invalid === 1 ? '1 assinatura não confere' : `${invalid} assinaturas não conferem`}</span>}
          </span> : <span className="text-muted-foreground">Nenhuma assinatura no PDF</span>}
        </Fact>}
        {result.signatures && <Fact term="Carimbo do tempo"
          note={stamped ? 'Uma autoridade de carimbo do tempo registrou a hora em que o PDF foi assinado.'
            : result.registered ? 'A hora da assinatura é a que a Justisia registrou, sem a confirmação de uma autoridade de carimbo do tempo.'
            : 'A hora da assinatura é a que o próprio selo declara, sem a confirmação de uma autoridade de carimbo do tempo.'}>
          {stamped ? <span className="font-medium text-success-ink">Presente</span> : <span>Sem carimbo do tempo</span>}
        </Fact>}
        {(result.registered || seals.length > 0) && <Fact term="Identidade do selo"
          note={selfSigned ? 'Autoassinado quer dizer que o PDF está selado pela Justisia e qualquer alteração aparece aqui. O Adobe Acrobat e o ITI Validar mostram essa identidade como não confiável, porque o certificado não é da ICP-Brasil.' : undefined}>
          {selfSigned ? <span className="grid gap-1"><span className="font-medium text-warning-ink">Selo autoassinado da Justisia</span><span>Não é certificado ICP-Brasil.</span></span>
            : <span className="font-medium text-success-ink">Certificado reconhecido</span>}
        </Fact>}
        {tail > 0 && <Fact term="Depois do selo" note="São dados acrescentados ao fim do arquivo que nenhuma assinatura cobre.">
          <span className="font-medium text-warning-ink tabular-nums">{tail.toLocaleString('pt-BR')} bytes sem assinatura no fim do arquivo</span>
        </Fact>}
      </dl>
    </section>

    <section aria-labelledby="verify-technical" className="grid min-w-0 gap-3">
      <h3 id="verify-technical" className="text-[15px] font-normal text-muted-foreground">Dados técnicos</h3>
      <dl className="grid border-t border-line">
        {result.signatures && seals.length > 0 && !stamped && <Fact term="Nível da assinatura" note="Assinatura PAdES básica, sem carimbo do tempo.">PAdES-B-B</Fact>}
        <Fact term="SHA-256" note="A impressão digital do arquivo. Qualquer mudança no PDF, por menor que seja, gera outro valor.">
          <span className="font-mono text-[12.5px] [overflow-wrap:anywhere]">{result.sha256}</span>
        </Fact>
      </dl>
    </section>

    <Button variant="outline" className="w-fit" onClick={onReset}><ArrowCounterClockwiseIcon aria-hidden="true" className="size-4" />Conferir outro PDF</Button>
  </div>;
}

export function VerifyPage({ siteKey }: { siteKey?: string }) {
  const [mode, setMode] = useState<'pdf' | 'hash'>('pdf');
  const [file, setFile] = useState<File | null>(null);
  const [hash, setHash] = useState('');
  const [challenge, setChallenge] = useState('');
  const [resetKey, setResetKey] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ verification: Verification; fileName: string | null } | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const hashId = useId();
  const verdict = useRef<HTMLDivElement>(null);

  const normalized = hash.trim().toLowerCase();
  const hashValid = /^[0-9a-f]{64}$/.test(normalized);
  const canSubmit = !pending && (mode === 'pdf' ? Boolean(file) : hashValid) && (!siteKey || Boolean(challenge));

  function choose(next: File | null) {
    setError('');
    if (!next) { setFile(null); return; }
    if (next.type && next.type !== 'application/pdf' && !/\.pdf$/i.test(next.name)) { setError('Escolha um arquivo PDF.'); return; }
    if (next.size > MAX_BYTES) { setError('O PDF passa de 10 MB. Cole o SHA-256 do arquivo no lugar.'); return; }
    setFile(next);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    setPending(true); setError('');
    try {
      let body: unknown;
      if (mode === 'pdf' && file) {
        const form = new FormData();
        form.set('pdf', file);
        if (challenge) form.set('turnstileToken', challenge);
        body = await signJsonCall('/api/sign/verify', { method: 'POST', body: form });
      } else {
        body = await signJsonCall('/api/sign/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sha256: normalized, turnstileToken: challenge || undefined }) });
      }
      const verification = verificationDto.parse(body);
      // The page checks its own reading of the file against what the server hashed.
      if (mode === 'pdf' && file && await sha256Hex(new Uint8Array(await file.arrayBuffer())) !== verification.sha256) throw new Error('O arquivo mudou durante o envio. Tente de novo.');
      setResult({ verification, fileName: mode === 'pdf' ? file?.name ?? null : null });
      requestAnimationFrame(() => verdict.current?.querySelector<HTMLElement>('#verify-verdict')?.focus());
    } catch (cause) {
      const message = cause instanceof SignRequestError && cause.code === 'SIGN_INPUT_INVALID' ? 'Este arquivo não é um PDF válido.'
        : cause instanceof Error && !(cause instanceof z.ZodError) ? cause.message : 'Não foi possível conferir agora. Tente de novo.';
      setError(message);
    } finally {
      setPending(false);
      if (siteKey) setResetKey(value => value + 1);
    }
  }

  function reset() { setResult(null); setFile(null); setHash(''); setError(''); if (picker.current) picker.current.value = ''; }

  const size = file ? `${(file.size / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB` : '';
  return <PaperFrame width="narrow">
    <div ref={verdict} className="grid min-w-0 gap-10">
      <header className="grid gap-3">
        <h1 className="text-[28px] leading-[1.15] font-normal tracking-[-0.025em] text-balance md:text-[38px]">Conferir documento assinado</h1>
        {!result && <p className="max-w-[56ch] text-[16px] leading-relaxed text-pretty text-muted-foreground">Envie o PDF que você recebeu para saber se ele está íntegro e se a Justisia o registrou. Não precisa entrar.</p>}
      </header>

      {result ? <Result result={result.verification} fileName={result.fileName} onReset={reset} />
        : <form onSubmit={event => void submit(event)} className="grid min-w-0 gap-6" aria-busy={pending} noValidate>
          <div role="radiogroup" aria-label="O que conferir" className="flex flex-wrap gap-1">
            {([['pdf', 'Enviar PDF'], ['hash', 'Colar SHA-256']] as const).map(([value, label]) =>
              <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => { setMode(value); setError(''); }}
                className={cn('inline-flex h-9 items-center rounded-full px-3.5 text-sm transition-colors duration-150 ease-(--ease) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring max-md:h-11',
                  mode === value ? 'bg-primary text-primary-foreground' : 'bg-secondary text-foreground hover:bg-selected')}>{label}</button>)}
          </div>

          {mode === 'pdf' ? <label
            onDragOver={event => event.preventDefault()}
            onDrop={event => { event.preventDefault(); choose(event.dataTransfer.files[0] ?? null); }}
            className={cn('flex min-w-0 cursor-pointer items-center gap-4 rounded-lg border border-dashed border-control-edge px-4 py-5 transition-colors duration-150 ease-(--ease) focus-within:ring-2 focus-within:ring-ring hover:bg-accent md:px-6 md:py-7',
              !file && 'flex-col justify-center text-center sm:py-10')}>
            {file ? <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-[9px] bg-file-pdf-soft"><FilePdfIcon className="size-5 text-file-pdf" /></span>
              : <UploadSimpleIcon aria-hidden="true" className="size-8 text-muted-foreground" />}
            <span className="grid min-w-0 gap-1">
              <span className="min-w-0 text-[15.5px] font-medium [overflow-wrap:anywhere]">{file ? breakable(file.name) : 'Escolher o PDF'}</span>
              <span className="text-[13px] text-muted-foreground">{file ? `PDF, ${size}. Toque para trocar.` : 'Ou arraste o arquivo para cá. Até 10 MB.'}</span>
            </span>
            <input ref={picker} type="file" accept="application/pdf,.pdf" className="sr-only" onChange={event => choose(event.target.files?.[0] ?? null)} />
          </label>
            : <div className="grid gap-1.5">
              <label htmlFor={hashId} className="text-xs text-muted-foreground">SHA-256 do PDF (64 caracteres)</label>
              <Input id={hashId} className="font-mono text-[14px]" spellCheck={false} autoComplete="off" autoCapitalize="off" maxLength={80}
                value={hash} onChange={event => { setHash(event.target.value.replace(/\s/g, '')); setError(''); }}
                aria-invalid={(hash.length > 0 && !hashValid) || undefined} aria-describedby={`${hashId}-hint`} />
              <p id={`${hashId}-hint`} className={cn('text-[13px]', hash && !hashValid ? 'text-warning-ink' : 'text-muted-foreground')}>
                {hash && !hashValid ? `${normalized.replace(/[^0-9a-f]/g, '').length} de 64 caracteres hexadecimais` : 'Sem o arquivo, a conferência diz só se o documento foi registrado.'}
              </p>
            </div>}

          {siteKey && <TurnstileWidget siteKey={siteKey} action="sign-verify" resetKey={resetKey} onToken={setChallenge} onError={setError} />}
          <div className="grid gap-3">
            <Button type="submit" size="lg" className="w-full sm:w-fit sm:px-8" disabled={!canSubmit}>
              {pending && <CircleNotchIcon aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />}{pending ? 'Conferindo…' : 'Conferir'}
            </Button>
            <p role="status" className="sr-only">{pending ? (mode === 'pdf' ? 'Conferindo o PDF…' : 'Conferindo o SHA-256…') : ''}</p>
            {error && <p role="alert" className="flex items-start gap-2 text-[13.5px] text-destructive"><WarningCircleIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{error}</p>}
          </div>
          <p className="max-w-[60ch] text-[13px] leading-relaxed text-muted-foreground">O PDF é conferido e descartado. A Justisia não guarda o arquivo enviado aqui.</p>
        </form>}
    </div>
  </PaperFrame>;
}
