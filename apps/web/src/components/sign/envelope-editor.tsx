'use client';
import Link from 'next/link';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Chip, SegmentedBar, StatusText } from '@/components/canvas/canvas-controls';
import { viewTitle } from '@/components/canvas/canvas-page';
import { sectionTab, sectionTabRow } from '@/components/section-tabs';
import { BackLink } from '@/components/agenda-detail';
import { useRouter } from '@/components/lume/canvas-navigation';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  CheckCircleIcon, CircleNotchIcon, FilePdfIcon, MonitorIcon, PaperPlaneTiltIcon, PlusIcon, TrashIcon, WarningCircleIcon, XIcon,
} from '@/components/ui/icons';
import { clientHref } from '@k5/contracts/office-routes';
import { cn } from '@/lib/utils';
import { FieldPlacer, useEnvelopePdf } from './field-placer';
import type { SignFieldType } from './fields';
import {
  dateTime, deadlineWords, envelopeCall, envelopeDetailDto, EnvelopeRequestError, envelopeSummaryDto, envelopeUrl, fromLocalInput, json,
  placeableTypes, readEnvelope, roleLabel, savableLayout, sendProblems, signerHue, signerReady, toLocalInput, typeLabel,
  type DraftCopy, type DraftField, type DraftLayout, type DraftSigner, type EnvelopeDetail, type SignerRole,
} from './office-envelope';

/*
 * A draft envelope, in three steps on one page: who signs (the client first, in the portal when the
 * access is active, then others by e-mail, in order), where each one signs (fields placed on the
 * PDF) and the review before sending. Every change saves itself through PATCH with the draft's
 * version. If another tab saved first (409), the page reads the draft again and keeps the edits made
 * here; if the envelope was sent or deleted meanwhile, it says so.
 */

type Step = 'signatarios' | 'campos' | 'revisar';
const steps: [Step, string][] = [['signatarios', 'Signatários'], ['campos', 'Campos'], ['revisar', 'Revisar e enviar']];
type Save = { state: 'saved' | 'pending' | 'saving' } | { state: 'error'; message: string };
export type PortalSigner = { accessId: string; email: string } | null;

const inputClass = 'h-11 w-full min-w-0 rounded-full border border-input bg-background px-4 text-[16px] outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 md:h-9 md:text-[13.5px]';
const selectClass = cn(inputClass, 'pr-8');

function initialLayout(envelope: EnvelopeDetail, client: { name: string; email: string }, portal: PortalSigner): DraftLayout {
  const signers: DraftSigner[] = envelope.signers.map(signer => ({ id: signer.id, name: signer.name, email: signer.email, role: signer.role, order: signer.order, portalAccessId: signer.portalAccessId }));
  // A draft never saved starts with the client: in the portal when the envelope carries an active access.
  if (!signers.length && envelope.version === 1) {
    const linked = portal && envelope.portalAccessId === portal.accessId;
    if (linked || client.email) signers.push({
      id: crypto.randomUUID(), name: client.name, email: linked ? portal.email : client.email, role: 'client', order: 0, portalAccessId: linked ? portal.accessId : null,
    });
  }
  return {
    signers,
    fields: envelope.fields.flatMap(field => placeableTypes.includes(field.type as SignFieldType) || field.type === 'dropdown' || field.type === 'radio'
      ? [{ ...field, type: field.type as SignFieldType }] : []),
    copyRecipients: envelope.copyRecipients,
  };
}

export function EnvelopeEditor({ envelope, client, portal, caseName, onLeft }: {
  envelope: EnvelopeDetail;
  client: { id: string; name: string; email: string };
  portal: PortalSigner;
  caseName: string | null;
  /** The envelope left the draft state (sent here or elsewhere): the page shows it as sent. */
  onLeft: (envelope: EnvelopeDetail, notice?: string) => void;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>('signatarios');
  const [title, setTitle] = useState(envelope.title);
  const [expiresAt, setExpiresAt] = useState<string | null>(envelope.expiresAt);
  const [layout, setLayout] = useState<DraftLayout>(() => initialLayout(envelope, client, portal));
  const [save, setSave] = useState<Save>(() => ({ state: layout.signers.length > envelope.signers.length ? 'pending' : 'saved' }));
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const version = useRef(envelope.version);
  const dirty = useRef(layout.signers.length > envelope.signers.length);
  const latest = useRef({ title, expiresAt, layout });
  useEffect(() => { latest.current = { title, expiresAt, layout }; }, [title, expiresAt, layout]);
  const running = useRef<Promise<boolean> | null>(null);
  const again = useRef(false);
  const ended = useRef(false);

  const touch = useCallback(() => { dirty.current = true; setSave({ state: 'pending' }); }, []);
  const changeLayout = useCallback((update: (current: DraftLayout) => DraftLayout) => { setLayout(update); touch(); }, [touch]);

  // The latest `flush`, for the listeners and the follow-up save that outlive one render.
  const flushRef = useRef<() => Promise<boolean>>(async () => false);
  /** One PATCH at a time; a change made meanwhile goes up right after. Resolves true once saved. */
  const flush = useCallback(async (): Promise<boolean> => {
    if (ended.current) return false;
    if (running.current) { again.current = true; return running.current.then(() => flushRef.current()); }
    if (!dirty.current) return true;
    const work = (async () => {
      dirty.current = false; setSave({ state: 'saving' });
      const body = () => {
        const current = latest.current;
        const future = current.expiresAt === null || Date.parse(current.expiresAt) > Date.now();
        return {
          version: version.current, ...(current.title.trim() ? { title: current.title.trim() } : {}),
          ...(future ? { expiresAt: current.expiresAt } : {}), layout: savableLayout(current.layout).layout,
        };
      };
      try {
        let saved;
        try { saved = await envelopeCall(envelopeUrl(envelope.id), envelopeSummaryDto, json('PATCH', body())); }
        catch (error) {
          if (!(error instanceof EnvelopeRequestError) || error.status !== 409) throw error;
          // Saved or sent elsewhere: read it again, keep this tab's edits while it is still a draft.
          const fresh = await readEnvelope(envelope.id);
          if (fresh.status !== 'draft') { ended.current = true; onLeft(fresh, 'Este envelope foi enviado em outra aba. As edições feitas aqui depois disso não entraram.'); return false; }
          version.current = fresh.version;
          setNote('O rascunho foi salvo em outra aba. Mantivemos as edições desta tela por cima.');
          saved = await envelopeCall(envelopeUrl(envelope.id), envelopeSummaryDto, json('PATCH', body()));
        }
        version.current = saved.version;
        setSave(dirty.current ? { state: 'pending' } : { state: 'saved' });
        return true;
      } catch (error) {
        dirty.current = true;
        if (error instanceof EnvelopeRequestError && error.status === 404) {
          ended.current = true;
          setSave({ state: 'error', message: 'Este rascunho foi excluído em outra aba.' });
          return false;
        }
        setSave({ state: 'error', message: error instanceof Error ? error.message : 'Não foi possível salvar o rascunho.' });
        return false;
      }
    })();
    running.current = work;
    const ok = await work;
    running.current = null;
    if (again.current) { again.current = false; return flushRef.current(); }
    return ok;
  }, [envelope.id, onLeft]);
  useEffect(() => { flushRef.current = flush; }, [flush]);

  // Autosave a moment after the last change, and on leaving the tab.
  useEffect(() => {
    if (save.state !== 'pending') return;
    const timer = window.setTimeout(() => void flush(), 900);
    return () => window.clearTimeout(timer);
  }, [save, title, expiresAt, layout, flush]);
  useEffect(() => {
    const hidden = () => { if (document.visibilityState === 'hidden') void flushRef.current(); };
    const leaving = (event: BeforeUnloadEvent) => { if (dirty.current) event.preventDefault(); };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('beforeunload', leaving);
    return () => { document.removeEventListener('visibilitychange', hidden); window.removeEventListener('beforeunload', leaving); void flushRef.current(); };
  }, []);

  const problems = sendProblems(layout, title, expiresAt);
  const incomplete = savableLayout(layout).left;

  async function send() {
    setSendError('');
    if (problems.length) return;
    setSending(true);
    try {
      if (!await flush()) { setSendError('Salve o rascunho antes de enviar.'); return; }
      try { await envelopeCall(envelopeUrl(envelope.id, '/send'), envelopeSummaryDto, json('POST', { version: version.current })); }
      catch (error) {
        if (!(error instanceof EnvelopeRequestError) || error.status !== 409) throw error;
        const fresh = await readEnvelope(envelope.id);
        if (fresh.status !== 'draft') { ended.current = true; onLeft(fresh, 'Este envelope já tinha sido enviado em outra aba.'); return; }
        version.current = fresh.version;
        await envelopeCall(envelopeUrl(envelope.id, '/send'), envelopeSummaryDto, json('POST', { version: version.current }));
      }
      ended.current = true;
      onLeft(await envelopeCall(envelopeUrl(envelope.id), envelopeDetailDto), 'Envelope enviado. Cada pessoa recebe o pedido na sua vez.');
    } catch (error) {
      setSendError(error instanceof Error ? error.message : 'Não foi possível enviar o envelope.');
    } finally { setSending(false); }
  }

  async function remove() {
    setDeleting(true);
    try {
      await flush().catch(() => false);
      await envelopeCall(envelopeUrl(envelope.id), envelopeSummaryDto.partial().passthrough(), json('DELETE', { version: version.current }));
      ended.current = true; dirty.current = false;
      router.push(`${clientHref(client.id)}?portal=documentos`);
    } catch (error) {
      setSave({ state: 'error', message: error instanceof Error ? error.message : 'Não foi possível excluir o rascunho.' });
      setDeleting(false);
    }
  }

  const signatureHolders = new Set(layout.fields.filter(field => field.type === 'signature').map(field => field.signerId));
  const stepDone: Record<Step, boolean> = {
    signatarios: layout.signers.length > 0 && layout.signers.every(signerReady),
    campos: layout.signers.length > 0 && layout.signers.every(signer => signatureHolders.has(signer.id)),
    revisar: false,
  };

  return <div className="@container mx-auto flex w-full max-w-[1180px] flex-col gap-6 px-4 pt-[18px] pb-24 md:gap-8 md:px-10 md:pt-8 md:pb-16">
    <div className="flex flex-col gap-3">
      <BackLink href={`${clientHref(client.id)}?portal=documentos`}>{client.name}</BackLink>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-[13px] text-muted-foreground">Rascunho de envelope</p>
          <h1 className={cn(viewTitle, 'min-w-0 break-words')}>{title.trim() || 'Envelope sem título'}</h1>
        </div>
        <SaveLine save={save} incomplete={incomplete} retry={() => { dirty.current = true; void flush(); }} />
      </div>
      {note && <p role="status" className="text-[13.5px] text-warning-ink">{note}</p>}
    </div>

    <div role="tablist" aria-label="Etapas do envelope" className={sectionTabRow}>
      {steps.map(([id, label], index) => <button key={id} type="button" role="tab" id={`envelope-tab-${id}`} aria-selected={step === id} aria-controls={`envelope-step-${id}`}
        className={cn(sectionTab(step === id), 'gap-2')} onClick={() => setStep(id)}>
        {stepDone[id] ? <CheckCircleIcon aria-hidden="true" weight="fill" className="size-4 text-success" />
          : <span aria-hidden="true" className="grid size-4 place-items-center rounded-full bg-muted text-[11px] tabular-nums text-muted-foreground">{index + 1}</span>}
        {label}{stepDone[id] && <span className="sr-only">, pronto</span>}
      </button>)}
    </div>

    <div role="tabpanel" id={`envelope-step-${step}`} aria-labelledby={`envelope-tab-${step}`} className="min-w-0">
      {step === 'signatarios' ? <SignersStep layout={layout} portal={portal} change={changeLayout} next={() => setStep('campos')} />
        : step === 'campos' ? <FieldsStep envelopeId={envelope.id} layout={layout} change={changeLayout} next={() => setStep('revisar')} />
        : <ReviewStep envelope={envelope} caseName={caseName} title={title} expiresAt={expiresAt} layout={layout} problems={problems}
          setTitle={value => { setTitle(value); touch(); }} setExpiresAt={value => { setExpiresAt(value); touch(); }}
          sending={sending} sendError={sendError} send={() => void send()} goTo={setStep} />}
    </div>

    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
      <p className="text-[13px] text-muted-foreground">Criado em {dateTime(envelope.createdAt)}. Só sai quando você enviar.</p>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="ghost" className="text-destructive hover:text-destructive [&_svg]:size-4" disabled={deleting}><TrashIcon aria-hidden="true" />Excluir rascunho</Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir este rascunho?</AlertDialogTitle>
            <AlertDialogDescription>O rascunho e a cópia do PDF saem da Signum. O documento original continua onde estava.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter rascunho</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => void remove()}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  </div>;
}

function SaveLine({ save, incomplete, retry }: { save: Save; incomplete: number; retry: () => void }) {
  return <p aria-live="polite" className="flex min-h-6 items-center gap-2 text-[13px]">
    {save.state === 'error' ? <><WarningCircleIcon aria-hidden="true" className="size-4 text-destructive" /><span className="text-destructive">{save.message}</span>
      <Button variant="ghost" size="sm" onClick={retry}>Tentar de novo</Button></>
      : save.state === 'saving' ? <><CircleNotchIcon aria-hidden="true" className="size-3.5 animate-spin text-muted-foreground motion-reduce:animate-none" /><span className="text-muted-foreground">Salvando…</span></>
      : save.state === 'pending' ? <span className="text-muted-foreground">Alterações por salvar</span>
      : <><CheckCircleIcon aria-hidden="true" className="size-4 text-success" /><span className="text-muted-foreground">
        {incomplete ? `Rascunho salvo, menos ${incomplete === 1 ? 'uma linha incompleta' : `${incomplete} linhas incompletas`}` : 'Rascunho salvo'}</span></>}
  </p>;
}

function nextOrder(signers: DraftSigner[]) {
  return signers.length ? Math.max(...signers.map(signer => signer.order)) : 0;
}

function SignersStep({ layout, portal, change, next }: { layout: DraftLayout; portal: PortalSigner; change: (update: (current: DraftLayout) => DraftLayout) => void; next: () => void }) {
  const id = useId();
  const emails = layout.signers.map(signer => signer.email.trim().toLowerCase());
  const add = (role: SignerRole) => change(current => ({ ...current, signers: [...current.signers, {
    id: crypto.randomUUID(), name: '', email: '', role, order: nextOrder(current.signers), portalAccessId: null,
  }] }));
  const update = (signerId: string, patch: Partial<DraftSigner>) => change(current => ({ ...current, signers: current.signers.map(signer => signer.id === signerId ? { ...signer, ...patch } : signer) }));
  const removeSigner = (signerId: string) => change(current => ({ ...current, signers: current.signers.filter(signer => signer.id !== signerId), fields: current.fields.filter(field => field.signerId !== signerId) }));
  const addCopy = () => change(current => ({ ...current, copyRecipients: [...current.copyRecipients, { id: crypto.randomUUID(), name: '', email: '' }] }));
  const updateCopy = (copyId: string, patch: Partial<DraftCopy>) => change(current => ({ ...current, copyRecipients: current.copyRecipients.map(copy => copy.id === copyId ? { ...copy, ...patch } : copy) }));
  const removeCopy = (copyId: string) => change(current => ({ ...current, copyRecipients: current.copyRecipients.filter(copy => copy.id !== copyId) }));
  const clientInPortal = layout.signers.some(signer => signer.portalAccessId);

  return <div className="flex max-w-[860px] flex-col gap-10">
    <section aria-labelledby={`${id}-who`} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <h2 id={`${id}-who`} className="font-heading text-[20px] tracking-[-0.015em]">Quem assina</h2>
        <p className="max-w-[56ch] text-[15px] leading-relaxed text-pretty text-muted-foreground">Quem tem o mesmo número assina ao mesmo tempo. O número seguinte recebe o pedido quando todos antes dele assinarem.</p>
      </div>
      {!portal && !clientInPortal && <p className="text-[13.5px] text-warning-ink">O cliente não tem portal ativo, então recebe um link por e-mail.</p>}
      <ol className="flex flex-col gap-3">
        {layout.signers.map((signer, index) => {
          const hue = signerHue(index);
          const locked = Boolean(signer.portalAccessId);
          const duplicate = signer.email.trim() && emails.filter(email => email === signer.email.trim().toLowerCase()).length > 1;
          const rowId = `${id}-${signer.id}`;
          return <li key={signer.id} className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 rounded-lg bg-canvas px-3 py-3 md:px-4">
            <span aria-hidden="true" className={cn('mt-3 size-3 rounded-full md:mt-2.5', hue.dot)} />
            <div className="grid min-w-0 gap-3 @2xl:grid-cols-[88px_140px_minmax(0,1fr)_minmax(0,1.2fr)_auto] @2xl:items-end">
              <Small label="Ordem" htmlFor={`${rowId}-order`}>
                <select id={`${rowId}-order`} className={selectClass} value={signer.order} onChange={event => update(signer.id, { order: Number(event.target.value) })}>
                  {Array.from({ length: Math.max(layout.signers.length, signer.order + 1) }, (_, order) => <option key={order} value={order}>{order + 1}º</option>)}
                </select>
              </Small>
              <Small label="Papel" htmlFor={`${rowId}-role`}>
                <select id={`${rowId}-role`} className={selectClass} value={signer.role} disabled={locked} onChange={event => update(signer.id, { role: event.target.value as SignerRole })}>
                  {Object.entries(roleLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </Small>
              <Small label="Nome" htmlFor={`${rowId}-name`}>
                <input id={`${rowId}-name`} className={inputClass} maxLength={160} autoComplete="off" value={signer.name} disabled={locked}
                  aria-invalid={!signer.name.trim() || undefined} onChange={event => update(signer.id, { name: event.target.value })} />
              </Small>
              <Small label="E-mail" htmlFor={`${rowId}-email`}>
                <input id={`${rowId}-email`} type="email" inputMode="email" className={inputClass} maxLength={320} autoComplete="off" value={signer.email} disabled={locked}
                  aria-invalid={(signer.email.trim() && !signerReady({ ...signer, name: 'x' })) || duplicate || undefined}
                  aria-describedby={`${rowId}-channel`} onChange={event => update(signer.id, { email: event.target.value })} />
              </Small>
              <Button variant="ghost" size="icon" className="justify-self-start text-muted-foreground @2xl:mb-0.5" aria-label={`Retirar ${signer.name || 'signatário'}`} onClick={() => removeSigner(signer.id)}>
                <XIcon aria-hidden="true" />
              </Button>
              <p id={`${rowId}-channel`} className="text-[13px] @2xl:col-span-5">
                {locked ? <StatusText tone="success">Assina no portal do cliente</StatusText>
                  : duplicate ? <StatusText tone="danger">Outro signatário usa este e-mail</StatusText>
                  : <span className="text-muted-foreground">Recebe o link por e-mail e confirma com um código</span>}
              </p>
            </div>
          </li>;
        })}
      </ol>
      {!layout.signers.length && <p className="text-[14px] text-muted-foreground">Inclua ao menos uma pessoa para assinar.</p>}
      <div className="flex flex-wrap gap-2">
        {(['witness', 'spouse', 'lawyer', 'other'] as const).map(role => <Chip key={role} onClick={() => add(role)}><PlusIcon aria-hidden="true" />{roleLabel[role]}</Chip>)}
        {!layout.signers.some(signer => signer.role === 'client') && <Chip onClick={() => add('client')}><PlusIcon aria-hidden="true" />Cliente</Chip>}
      </div>
    </section>

    <section aria-labelledby={`${id}-copies`} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <h2 id={`${id}-copies`} className="font-heading text-[20px] tracking-[-0.015em]">Cópias</h2>
        <p className="max-w-[56ch] text-[15px] leading-relaxed text-pretty text-muted-foreground">Quem recebe o PDF assinado e o certificado ao final, sem assinar. É opcional.</p>
      </div>
      {layout.copyRecipients.length > 0 && <ul className="flex flex-col gap-3">{layout.copyRecipients.map(copy => {
        const rowId = `${id}-copy-${copy.id}`;
        return <li key={copy.id} className="grid min-w-0 gap-3 rounded-lg bg-canvas px-3 py-3 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto] @2xl:items-end md:px-4">
          <Small label="Nome" htmlFor={`${rowId}-name`}><input id={`${rowId}-name`} className={inputClass} maxLength={160} value={copy.name} onChange={event => updateCopy(copy.id, { name: event.target.value })} /></Small>
          <Small label="E-mail" htmlFor={`${rowId}-email`}><input id={`${rowId}-email`} type="email" inputMode="email" className={inputClass} maxLength={320} value={copy.email} onChange={event => updateCopy(copy.id, { email: event.target.value })} /></Small>
          <Button variant="ghost" size="icon" className="justify-self-start text-muted-foreground" aria-label={`Retirar cópia de ${copy.name || 'destinatário'}`} onClick={() => removeCopy(copy.id)}><XIcon aria-hidden="true" /></Button>
        </li>;
      })}</ul>}
      <Chip className="self-start" onClick={addCopy}><PlusIcon aria-hidden="true" />Adicionar cópia</Chip>
    </section>

    <Button className="self-start" onClick={next}>Continuar para os campos</Button>
  </div>;
}

function Small({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return <div className="flex min-w-0 flex-col gap-1.5"><label htmlFor={htmlFor} className="text-xs text-muted-foreground">{label}</label>{children}</div>;
}

function FieldsStep({ envelopeId, layout, change, next }: { envelopeId: string; layout: DraftLayout; change: (update: (current: DraftLayout) => DraftLayout) => void; next: () => void }) {
  const { pdf, retry } = useEnvelopePdf(envelopeId);
  const [signerId, setSignerId] = useState<string | null>(layout.signers[0]?.id ?? null);
  const [type, setType] = useState<SignFieldType | null>('signature');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const activeSigner = layout.signers.find(signer => signer.id === signerId) ?? layout.signers[0] ?? null;
  const looks = useMemo(() => layout.signers.map((signer, index) => ({ id: signer.id, name: signer.name.trim() || roleLabel[signer.role], hue: signerHue(index) })), [layout.signers]);
  const selected = layout.fields.find(field => field.id === selectedId) ?? null;
  const armed = activeSigner && type ? { type, signerId: activeSigner.id } : null;

  const updateField = (id: string, patch: Partial<DraftField>) => change(current => ({ ...current, fields: current.fields.map(field => field.id === id ? { ...field, ...patch } : field) }));
  const removeField = (id: string) => { change(current => ({ ...current, fields: current.fields.filter(field => field.id !== id) })); setSelectedId(null); };

  if (!layout.signers.length) return <p className="text-[14.5px] text-muted-foreground">Inclua quem assina na etapa Signatários antes de pôr os campos.</p>;

  const selectedLook = selected ? looks.find(look => look.id === selected.signerId) : null;
  return <div className="flex min-w-0 flex-col gap-5">
    <p className="flex items-start gap-2 text-[13.5px] text-muted-foreground md:hidden"><MonitorIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />No celular dá para conferir e ajustar os campos. Para pôr campos novos, o computador é mais confortável.</p>
    <div className="grid min-w-0 gap-6 @4xl:grid-cols-[280px_minmax(0,1fr)] @4xl:items-start">
      <aside aria-label="Ferramentas de campos" className="flex min-w-0 flex-col gap-6 @4xl:sticky @4xl:top-4">
        <div className="flex flex-col gap-2.5">
          <h2 className="text-[13px] text-muted-foreground">Quem assina este campo</h2>
          <div role="group" aria-label="Signatário dos novos campos" className="flex gap-1.5 overflow-x-auto pb-1 @4xl:flex-wrap @4xl:overflow-visible">
            {looks.map(look => <Chip key={look.id} pressed={activeSigner?.id === look.id} onClick={() => setSignerId(look.id)} className="max-w-[220px]">
              <span aria-hidden="true" className={cn('size-2.5 shrink-0 rounded-full', look.hue.dot)} /><span className="truncate">{look.name}</span>
            </Chip>)}
          </div>
        </div>
        <div className="flex flex-col gap-2.5">
          <h2 className="text-[13px] text-muted-foreground">Tipo de campo</h2>
          <div role="group" aria-label="Tipo do novo campo" className="flex gap-1.5 overflow-x-auto pb-1 @4xl:flex-wrap @4xl:overflow-visible">
            {placeableTypes.map(item => <Chip key={item} pressed={type === item} onClick={() => setType(current => current === item ? null : item)}>{typeLabel[item]}</Chip>)}
          </div>
          <p aria-live="polite" className="text-[13px] leading-relaxed text-muted-foreground">
            {armed ? <>Clique na página para pôr <span className="text-foreground">{typeLabel[armed.type].toLowerCase()}</span> de <span className={cn('font-medium', looks.find(look => look.id === armed.signerId)?.hue.text)}>{looks.find(look => look.id === armed.signerId)?.name}</span>, ou arraste para desenhar o tamanho.</>
              : 'Escolha um tipo para pôr campos. Sem tipo, um clique seleciona o campo.'}
          </p>
        </div>

        {selected && <div className="flex flex-col gap-3 rounded-lg bg-canvas px-4 py-4">
          <h2 className="text-[14px] font-medium">{typeLabel[selected.type]} <span className="font-normal text-muted-foreground">na página {selected.page}</span></h2>
          <Small label="De quem é" htmlFor="placer-owner">
            <select id="placer-owner" className={selectClass} value={selected.signerId} onChange={event => updateField(selected.id, { signerId: event.target.value })}>
              {looks.map(look => <option key={look.id} value={look.id}>{look.name}</option>)}
            </select>
          </Small>
          <label className="flex min-h-11 items-center gap-3 text-[14px] md:min-h-0">
            <input type="checkbox" className="size-4 accent-foreground" checked={selected.type === 'signature' || selected.required} disabled={selected.type === 'signature'}
              onChange={event => updateField(selected.id, { required: event.target.checked })} />
            {selected.type === 'signature' ? 'Assinatura é sempre obrigatória' : 'Obrigatório'}
          </label>
          <p className="text-[12.5px] leading-relaxed text-muted-foreground">Setas movem, Shift acelera, Alt e setas mudam o tamanho, Delete exclui.</p>
          <Button variant="outline" className="self-start text-destructive hover:text-destructive [&_svg]:size-4" onClick={() => removeField(selected.id)}><TrashIcon aria-hidden="true" />Excluir campo</Button>
          {selectedLook && <span className="sr-only">Campo de {selectedLook.name}</span>}
        </div>}

        <Checklist layout={layout} looks={looks} onPick={setSignerId} />
      </aside>

      <div className="min-w-0 rounded-4xl bg-canvas p-3 md:p-6">
        {pdf.state === 'loading' ? <div role="status" aria-label="Carregando o PDF" className="mx-auto aspect-[1/1.414] w-full max-w-[640px] rounded-md bg-muted" />
          : pdf.state === 'error' ? <div className="flex flex-wrap items-center gap-3 py-10"><p role="alert" className="text-[13.5px] text-destructive">{pdf.message}</p><Button variant="outline" onClick={retry}>Tentar novamente</Button></div>
          : <FieldPlacer doc={pdf.doc} ratios={pdf.ratios} fields={layout.fields} signers={looks} armed={armed} selectedId={selectedId}
            onAdd={field => { change(current => ({ ...current, fields: [...current.fields, { ...field, required: true }] })); setSelectedId(field.id); setType(null); }}
            onChange={(id, box) => updateField(id, box)} onSelect={setSelectedId} onRemove={removeField} />}
      </div>
    </div>
    <Button className="self-start" onClick={next}>Revisar e enviar</Button>
  </div>;
}

/** Each signer needs a signature field before the envelope can go (`sendSignEnvelope`). */
function Checklist({ layout, looks, onPick }: { layout: DraftLayout; looks: { id: string; name: string; hue: ReturnType<typeof signerHue> }[]; onPick: (id: string) => void }) {
  const ready = looks.filter(look => layout.fields.some(field => field.signerId === look.id && field.type === 'signature')).length;
  return <div className="flex flex-col gap-2.5">
    <h2 className="text-[13px] text-muted-foreground">Assinaturas no documento</h2>
    <SegmentedBar units label={`${ready} de ${looks.length} signatários com campo de assinatura`}
      parts={[{ value: ready, tone: 'success' }, { value: looks.length - ready, tone: 'muted' }]} />
    <ul className="flex flex-col">
      {looks.map(look => {
        const mine = layout.fields.filter(field => field.signerId === look.id);
        const signatures = mine.filter(field => field.type === 'signature').length;
        return <li key={look.id}>
          <button type="button" onClick={() => onPick(look.id)} className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-2.5 rounded-md px-2 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
            <span aria-hidden="true" className={cn('size-2.5 shrink-0 rounded-full', look.hue.dot)} />
            <span className="min-w-0 flex-1 truncate text-[13.5px]">{look.name}</span>
            {signatures ? <StatusText tone="success" className="shrink-0 text-[12.5px]">{mine.length === 1 ? '1 campo' : `${mine.length} campos`}</StatusText>
              : <StatusText tone="danger" className="shrink-0 text-[12.5px]">Falta assinatura</StatusText>}
          </button>
        </li>;
      })}
    </ul>
  </div>;
}

function ReviewStep({ envelope, caseName, title, expiresAt, layout, problems, setTitle, setExpiresAt, sending, sendError, send, goTo }: {
  envelope: EnvelopeDetail; caseName: string | null; title: string; expiresAt: string | null; layout: DraftLayout; problems: string[];
  setTitle: (value: string) => void; setExpiresAt: (value: string | null) => void; sending: boolean; sendError: string; send: () => void; goTo: (step: Step) => void;
}) {
  const id = useId();
  const [openedAt] = useState(() => Date.now());
  const orders = [...new Set(layout.signers.map(signer => signer.order))].sort((a, b) => a - b);
  const deadline = deadlineWords(expiresAt);
  return <div className="grid min-w-0 gap-10 @4xl:grid-cols-[240px_minmax(0,1fr)] @4xl:items-start">
    <div className="flex flex-col gap-3">
      <div className="overflow-hidden rounded-lg bg-canvas p-3">
        {envelope.thumbnailAvailable
          // A JPEG the server drew from page one; nothing for next/image to optimize behind the session.
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={envelopeUrl(envelope.id, '/downloads/thumbnail')} alt={`Primeira página de ${envelope.source.filename}`} className="mx-auto w-full max-w-[220px] rounded-sm bg-white shadow-(--shadow-float)" />
          : <div className="grid aspect-[1/1.414] place-items-center rounded-sm bg-card text-muted-foreground"><FilePdfIcon aria-hidden="true" className="size-10" /></div>}
      </div>
      <p className="text-[13px] break-words text-muted-foreground">{envelope.source.filename}, {envelope.source.pages === 1 ? '1 página' : `${envelope.source.pages} páginas`}</p>
      <Button asChild variant="ghost" size="sm" className="-ml-3 self-start text-muted-foreground"><a href={envelopeUrl(envelope.id, '/downloads/source')}>Baixar o original</a></Button>
    </div>

    <div className="flex min-w-0 max-w-[640px] flex-col gap-10">
      <section aria-label="Detalhes" className="grid gap-4 @2xl:grid-cols-2">
        <Small label="Título que os signatários veem" htmlFor={`${id}-title`}>
          <Input id={`${id}-title`} maxLength={200} value={title} onChange={event => setTitle(event.target.value)} aria-invalid={!title.trim() || undefined} />
        </Small>
        <Small label="Prazo para assinar (opcional)" htmlFor={`${id}-deadline`}>
          <Input id={`${id}-deadline`} type="datetime-local" value={toLocalInput(expiresAt)} min={toLocalInput(new Date(openedAt + 3_600_000).toISOString())}
            onChange={event => setExpiresAt(fromLocalInput(event.target.value))} />
        </Small>
        <p className="text-[13px] text-muted-foreground @2xl:col-span-2">
          {deadline ? <StatusText tone={deadline.tone}>{deadline.text}</StatusText> : 'Sem prazo: o pedido fica aberto até todos assinarem ou você cancelar.'}
          {caseName ? ` Caso: ${caseName}.` : ''}
        </p>
      </section>

      <section aria-labelledby={`${id}-order`} className="flex flex-col gap-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id={`${id}-order`} className="font-heading text-[20px] tracking-[-0.015em]">Ordem de assinatura</h2>
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => goTo('signatarios')}>Editar</Button>
        </div>
        {orders.length ? <ol className="flex flex-col gap-4">{orders.map((order, step) => <li key={order} className="grid grid-cols-[32px_minmax(0,1fr)] gap-3">
          <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-muted text-[13px] tabular-nums">{step + 1}</span>
          <div className="flex min-w-0 flex-col gap-1">
            <span className="sr-only">{step === 0 ? 'Primeiro' : `Depois, ${step + 1}º`}: </span>
            {layout.signers.map((signer, index) => ({ signer, index })).filter(({ signer }) => signer.order === order).map(({ signer, index }) => <div key={signer.id} className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <span aria-hidden="true" className={cn('size-2.5 shrink-0 self-center rounded-full', signerHue(index).dot)} />
              <span className="truncate text-[14.5px] font-medium">{signer.name.trim() || 'Sem nome'}</span>
              <span className="text-[13px] text-muted-foreground">{roleLabel[signer.role]}, {signer.portalAccessId ? 'no portal' : 'link por e-mail'}</span>
            </div>)}
          </div>
        </li>)}</ol> : <p className="text-[14px] text-muted-foreground">Ninguém ainda.</p>}
        {layout.copyRecipients.length > 0 && <p className="text-[13.5px] text-muted-foreground">Cópia ao final para {layout.copyRecipients.map(copy => copy.name.trim() || copy.email).join(', ')}.</p>}
      </section>

      <section aria-label="Enviar" className="flex flex-col gap-4">
        {problems.length > 0 && <ul className="flex flex-col gap-1.5">{problems.map(problem => <li key={problem} className="flex items-start gap-2 text-[13.5px] text-destructive">
          <WarningCircleIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{problem}</li>)}</ul>}
        <div className="flex flex-wrap items-center gap-3">
          <Button size="lg" disabled={sending || problems.length > 0} onClick={send} className="[&_svg]:size-4">
            {sending ? <CircleNotchIcon aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : <PaperPlaneTiltIcon aria-hidden="true" />}
            {sending ? 'Enviando…' : 'Enviar para assinatura'}
          </Button>
          {!problems.length && <span className="text-[13px] text-muted-foreground">Depois de enviado, o documento e os campos não mudam.</span>}
        </div>
        {sendError && <p role="alert" className="flex items-start gap-2 text-[13.5px] text-destructive"><WarningCircleIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{sendError}</p>}
      </section>
      <p className="text-[12.5px] leading-relaxed text-muted-foreground">O PDF sai com o selo eletrônico da Signum, que mostra qualquer alteração. <Link className="underline underline-offset-4" href="/verify" target="_blank" rel="noopener">Como conferir um PDF assinado</Link>.</p>
    </div>
  </div>;
}
