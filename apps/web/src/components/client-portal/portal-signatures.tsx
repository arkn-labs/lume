'use client';
import { useState } from 'react';
import { SIGNATURE_ACCEPTANCE_TEXT, type ClientSignature } from '@/lib/client-portal/work-contracts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Failure, Field } from '@/components/honorarios/fields';
import { dateTime, portalPost, useAction } from './client';

/**
 * Documents the office asked the client to sign. The client opens the document, types the full
 * name and agrees; the server records the instant, the address, the browser and the hash of the
 * file. A simple electronic acceptance: the screen says what it is and what is kept.
 */
export function PortalSignatures({ accessId, signatures, reload, className }: { accessId: string; signatures: ClientSignature[]; reload: () => void; className: string }) {
  const pending = signatures.filter(item => item.state === 'pending');
  const signed = signatures.filter(item => item.state === 'signed');
  return <section aria-labelledby="portal-signatures" className={className}>
    <h2 id="portal-signatures" className="border-b pb-4 text-[19px] font-medium tracking-[-0.015em]">Documentos para assinar</h2>
    {pending.length ? <div className="divide-y">{pending.map(item => <SignForm key={item.id} accessId={accessId} item={item} reload={reload} />)}</div>
      : <p className="py-6 text-sm text-muted-foreground">Nenhum documento esperando a sua assinatura.</p>}
    {signed.length > 0 && <div className="border-t pt-4">
      <h3 className="pb-1 text-[15px] font-medium">Já assinados</h3>
      <div className="divide-y">{signed.map(item => <div key={item.id} className="min-w-0 py-3">
        <a className="inline-flex min-h-11 items-center break-all text-[15px] underline underline-offset-4" href={`${item.documentUrl}?inline=1`} target="_blank" rel="noopener noreferrer">{item.title}<span className="sr-only"> (abre em nova aba)</span></a>
        <p className="text-xs text-muted-foreground">Assinado por {item.signerName} em {dateTime(item.signedAt!)} · hash SHA-256 {item.documentSha256.slice(0, 12)}…</p>
      </div>)}</div>
    </div>}
  </section>;
}

function SignForm({ accessId, item, reload }: { accessId: string; item: ClientSignature; reload: () => void }) {
  const [name, setName] = useState('');
  const [agree, setAgree] = useState(false);
  const action = useAction();
  async function sign(event: React.FormEvent) {
    event.preventDefault();
    await action.run(async () => {
      await portalPost(`/api/client-portal/${encodeURIComponent(accessId)}/signatures/${encodeURIComponent(item.id)}`, { fullName: name, accept: agree });
      reload(); return 'Documento assinado. O escritório foi avisado.';
    });
  }
  return <div className="grid min-w-0 gap-4 py-5">
    <div className="min-w-0">
      <h3 className="break-words text-[15px] font-medium">{item.title}</h3>
      <p className="text-xs text-muted-foreground">Enviado pelo escritório em {dateTime(item.requestedAt)}</p>
      {item.message && <p className="mt-2 break-words whitespace-pre-wrap text-sm text-muted-foreground">{item.message}</p>}
    </div>
    <div className="flex flex-wrap items-center gap-3">
      <Button asChild variant="outline" className="min-h-11 rounded-full"><a href={`${item.documentUrl}?inline=1`} target="_blank" rel="noopener noreferrer">Abrir e ler o documento<span className="sr-only"> (abre em nova aba)</span></a></Button>
      <span className="text-xs text-muted-foreground">{item.firstViewedAt ? `Você abriu o documento em ${dateTime(item.firstViewedAt)}.` : 'Abra o documento para liberar a assinatura.'}</span>
    </div>
    <form onSubmit={event => void sign(event)} className="grid min-w-0 gap-4 rounded-2xl bg-muted p-4" noValidate>
      <fieldset className="grid min-w-0 gap-4" disabled={action.pending}>
        <Field label="Seu nome completo">{id => <Input id={id} className="min-h-11" name="fullName" autoComplete="name" required minLength={5} maxLength={160} value={name} onChange={event => setName(event.target.value)} />}</Field>
        <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm leading-relaxed">
          <input type="checkbox" className="mt-1 size-4 shrink-0 accent-foreground" checked={agree} onChange={event => setAgree(event.target.checked)} />
          <span><strong className="font-medium">Li e concordo.</strong> {SIGNATURE_ACCEPTANCE_TEXT}</span>
        </label>
        <p className="text-xs leading-relaxed text-muted-foreground">Ao assinar, o Lume guarda a data e a hora, o seu endereço de IP, o navegador e o hash do documento. É um aceite eletrônico simples, sem certificado digital ICP-Brasil.</p>
        <Button type="submit" className="min-h-11 w-full rounded-full sm:w-auto" disabled={!item.firstViewedAt || name.trim().split(/\s+/).length < 2 || !agree}>{action.pending ? 'Assinando…' : 'Assinar documento'}</Button>
      </fieldset>
      <Failure message={action.error} />{action.notice && <p role="status" className="text-sm">{action.notice}</p>}
    </form>
  </div>;
}
