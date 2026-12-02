'use client';
import { useId, useRef, useState } from 'react';
import { z } from 'zod';
import { TurnstileWidget } from '@/components/turnstile-widget';
import { Button } from '@/components/ui/button';
import { ArrowCounterClockwiseIcon, CheckCircleIcon, ClockIcon, FilePdfIcon, QuestionIcon, ShieldCheckIcon, UploadSimpleIcon, WarningCircleIcon, XIcon, type AppIcon } from '@/components/ui/icons';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { PaperFrame } from './paper-frame';
import { sha256Hex, signJsonCall, SignRequestError } from './sign-api';

/*
 * `/verify`: anyone checks a PDF (up to 10 MiB, checked by the processor) or only its SHA-256
 * against the documents Justisia completed (`POST /api/sign/verify`). The answer comes first,
 * as a mark and a word: intact, altered or not registered; the details follow.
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

const verdicts: Record<'intact' | 'altered' | 'unknown', { title: string; line: string; icon: AppIcon; tone: string; mark: string }> = {
  intact: { title: 'Íntegro', line: 'O arquivo não mudou depois do selo.', icon: ShieldCheckIcon, tone: 'text-success-ink', mark: 'text-success' },
  altered: { title: 'Alterado', line: 'O arquivo mudou depois de selado, ou o selo não confere.', icon: WarningCircleIcon, tone: 'text-destructive', mark: 'text-destructive' },
  unknown: { title: 'Sem registro', line: 'Este SHA-256 não corresponde a um documento concluído na Justisia.', icon: QuestionIcon, tone: 'text-foreground', mark: 'text-muted-foreground' },
};

const when = (instant: string) => new Date(instant).toLocaleString('pt-BR', { dateStyle: 'long', timeStyle: 'short' });

function Fact({ term, children }: { term: string; children: React.ReactNode }) {
  return <div className="grid gap-1 border-b border-line py-3.5 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-6">
    <dt className="text-[14px] text-muted-foreground">{term}</dt>
    <dd className="min-w-0 text-[15px]">{children}</dd>
  </div>;
}

function Result({ result, fileName, onReset }: { result: Verification; fileName: string | null; onReset: () => void }) {
  const verdict = verdicts[result.intact === true ? 'intact' : result.intact === false ? 'altered' : 'unknown'];
  const Icon = verdict.icon;
  const valid = (result.signatures ?? []).filter(signature => signature.valid) as Extract<z.infer<typeof signatureDto>, { valid: true }>[];
  const invalid = (result.signatures ?? []).filter(signature => !signature.valid).length;
  const seals = valid.filter(signature => signature.kind === 'signature');
  const stamped = valid.some(signature => signature.kind === 'timestamp' || signature.timestamped);
  const trusted = seals.some(signature => signature.trusted);
  const selfSigned = result.seal?.kind === 'self_signed' || (seals.length > 0 && !trusted);
  return <div className="grid min-w-0 gap-10">
    <section aria-labelledby="verify-verdict" className="grid gap-4 rounded-4xl bg-canvas px-6 py-8 md:px-10 md:py-10">
      <Icon aria-hidden="true" className={cn('size-12', verdict.mark)} weight={result.intact === true ? 'fill' : 'regular'} />
      <h2 id="verify-verdict" tabIndex={-1} className={cn('text-[34px] leading-tight font-normal tracking-[-0.025em] outline-none md:text-[44px]', verdict.tone)}>{verdict.title}</h2>
      <p className="max-w-[52ch] text-[16px] leading-relaxed text-muted-foreground">{!fileName && result.intact ? 'Este SHA-256 é de um PDF que a Justisia selou.' : verdict.line}</p>
      {result.registered && <p className="flex items-center gap-2 text-[15px] font-medium text-success-ink"><CheckCircleIcon className="size-5 text-success" weight="fill" />Registrado na Justisia</p>}
    </section>

    <dl className="grid border-t border-line">
      {fileName && <Fact term="Arquivo"><span className="flex min-w-0 items-center gap-2"><FilePdfIcon className="size-4 shrink-0 text-muted-foreground" /><span className="break-all">{fileName}</span></span></Fact>}
      {result.registered && result.title && <Fact term="Documento">{result.title}</Fact>}
      {result.registered && result.completedAt && <Fact term="Concluído em"><span className="tabular-nums">{when(result.completedAt)}</span></Fact>}
      {result.signatures && <Fact term="Assinaturas">
        {valid.length || invalid ? <span className="grid gap-1.5">
          {seals.length > 0 && <span className="font-medium text-success-ink">{seals.length === 1 ? 'Selo íntegro' : `${seals.length} selos íntegros`}</span>}
          {invalid > 0 && <span className="font-medium text-destructive">{invalid === 1 ? '1 assinatura não confere' : `${invalid} assinaturas não conferem`}</span>}
        </span> : <span className="text-muted-foreground">Nenhuma assinatura no PDF</span>}
      </Fact>}
      {result.signatures && <Fact term="Carimbo do tempo">
        {stamped ? <span className="flex items-center gap-2 font-medium text-success-ink"><ClockIcon className="size-4" />Presente</span> : <span className="text-muted-foreground">Sem carimbo (PAdES-B-B)</span>}
      </Fact>}
      {(result.registered || seals.length > 0) && <Fact term="Identidade do selo">
        {selfSigned ? <span className="grid gap-1"><span className="font-medium text-warning-ink">Selo autoassinado da Justisia</span><span className="text-[13.5px] text-muted-foreground">Não é certificado ICP-Brasil.</span></span>
          : <span className="font-medium text-success-ink">Certificado reconhecido</span>}
      </Fact>}
      {result.unsignedTailBytes !== null && result.unsignedTailBytes > 0 && <Fact term="Depois do selo">
        <span className="font-medium text-warning-ink tabular-nums">{result.unsignedTailBytes.toLocaleString('pt-BR')} bytes sem assinatura no fim do arquivo</span>
      </Fact>}
      <Fact term="SHA-256"><span className="font-mono text-[12.5px] break-all">{result.sha256}</span></Fact>
    </dl>

    {selfSigned && <p className="max-w-[60ch] text-[14px] leading-relaxed text-muted-foreground">
      Autoassinado quer dizer que o PDF está selado pela Justisia e qualquer alteração aparece aqui. O Adobe Acrobat e o ITI Validar mostram essa identidade como não confiável, porque o certificado não é da ICP-Brasil.
    </p>}
    <Button variant="outline" className="min-h-11 w-fit rounded-full" onClick={onReset}><ArrowCounterClockwiseIcon className="size-4" />Conferir outro</Button>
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

  return <PaperFrame narrow>
    <div ref={verdict} className="grid min-w-0 gap-10">
      <header className="grid gap-3">
        <h1 className="text-[30px] leading-tight font-normal tracking-[-0.025em] text-balance md:text-[40px]">Conferir documento assinado</h1>
        <p className="max-w-[52ch] text-[16px] leading-relaxed text-muted-foreground">Envie o PDF ou cole o SHA-256 para saber se o arquivo está íntegro e registrado na Justisia.</p>
      </header>

      {result ? <Result result={result.verification} fileName={result.fileName} onReset={reset} />
        : <form onSubmit={event => void submit(event)} className="grid min-w-0 gap-6" noValidate>
          <div role="radiogroup" aria-label="O que conferir" className="flex flex-wrap gap-2">
            {([['pdf', 'Enviar PDF'], ['hash', 'Colar SHA-256']] as const).map(([value, label]) =>
              <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => { setMode(value); setError(''); }}
                className={cn('inline-flex min-h-11 items-center rounded-full px-4 text-[14px] outline-none transition-colors duration-150 ease-(--ease) focus-visible:ring-2 focus-visible:ring-ring',
                  mode === value ? 'bg-primary text-primary-foreground' : 'bg-secondary text-foreground hover:bg-selected')}>{label}</button>)}
          </div>

          {mode === 'pdf' ? <label
            onDragOver={event => event.preventDefault()}
            onDrop={event => { event.preventDefault(); choose(event.dataTransfer.files[0] ?? null); }}
            className={cn('grid cursor-pointer justify-items-center gap-3 rounded-lg border-[1.5px] border-dashed px-6 py-10 text-center transition-colors duration-150 ease-(--ease) focus-within:ring-2 focus-within:ring-ring hover:bg-muted',
              file ? 'border-success/60 bg-success/5' : 'border-border-strong')}>
            {file ? <FilePdfIcon className="size-9 text-success" /> : <UploadSimpleIcon className="size-9 text-muted-foreground" />}
            <span className="max-w-full text-[16px] break-all">{file ? file.name : 'Escolher PDF'}</span>
            <span className="text-[13px] text-muted-foreground">{file ? `${(file.size / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB. Toque para trocar.` : 'Ou arraste o arquivo para cá. Até 10 MB.'}</span>
            <input ref={picker} type="file" accept="application/pdf,.pdf" className="sr-only" onChange={event => choose(event.target.files?.[0] ?? null)} />
          </label>
            : <div className="grid gap-1.5">
              <label htmlFor={hashId} className="text-[14px] text-muted-foreground">SHA-256 do PDF (64 caracteres)</label>
              <Input id={hashId} className="min-h-11 font-mono text-[14px]" spellCheck={false} autoComplete="off" autoCapitalize="off" maxLength={80}
                value={hash} onChange={event => { setHash(event.target.value.replace(/\s/g, '')); setError(''); }}
                aria-invalid={(hash.length > 0 && !hashValid) || undefined} aria-describedby={`${hashId}-hint`} />
              <p id={`${hashId}-hint`} className={cn('text-[13px]', hash && !hashValid ? 'text-warning-ink' : 'text-muted-foreground')}>
                {hash && !hashValid ? `${normalized.replace(/[^0-9a-f]/g, '').length} de 64 caracteres hexadecimais` : 'Sem o arquivo, a conferência diz só se o documento foi registrado.'}
              </p>
            </div>}

          {siteKey && <TurnstileWidget siteKey={siteKey} action="sign-verify" resetKey={resetKey} onToken={setChallenge} onError={setError} />}
          <Button type="submit" size="lg" className="min-h-11 w-full rounded-full sm:w-fit sm:px-8" disabled={!canSubmit}>{pending ? 'Conferindo…' : 'Conferir'}</Button>
          {error && <p role="alert" className="flex items-start gap-2 text-[13.5px] text-destructive"><XIcon className="mt-0.5 size-4 shrink-0" />{error}</p>}
          <p className="max-w-[60ch] text-[13px] leading-relaxed text-muted-foreground">O PDF é conferido e descartado. A Justisia não guarda o arquivo enviado aqui.</p>
        </form>}
    </div>
  </PaperFrame>;
}
