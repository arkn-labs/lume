'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { StatusText } from '@/components/canvas/canvas-controls';
import { viewTitle } from '@/components/canvas/canvas-page';
import { BackLink } from '@/components/agenda-detail';
import { RowsLoading } from '@/components/agenda-rows';
import { useRouter } from '@/components/lume/canvas-navigation';
import { CanvasMeta } from '@/components/shell/shell-context';
import { portalGet } from '@/components/client-portal/client';
import { CaseSelect, knownCase, type PortalCase } from '@/components/client-portal/office-vault';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CircleNotchIcon, FilePdfIcon, PencilLineIcon, UsersThreeIcon, PaperPlaneTiltIcon, WarningCircleIcon } from '@/components/ui/icons';
import { portalManageDto, type PortalManage } from '@/lib/client-portal/contracts';
import { clientHref, envelopeHref } from '@/lib/office-routes';
import { capabilityQuery, queryErrorMessage, useCapabilityQuery } from '@/lib/query/workspace-query';
import { cn } from '@/lib/utils';
import { envelopeCall, envelopeSummaryDto, fromLocalInput, json, toLocalInput } from './office-envelope';
import { SourcePicker, stripPdf, type ChosenSource } from './source-picker';

/*
 * "Pedir assinatura": the first step of an envelope, before there is one. The office picks the PDF
 * (a Cofre PDF, a saved Justisia document, a PDF already in the portal or a fee proposal, or one sent
 * from the computer), the title the signers see, the case and an optional deadline. Creating it makes a draft, and the page
 * moves to the draft's editor, where the signers and the fields are set.
 */

/** Where the page starts: a Cofre PDF (`documentId`, `name`) or a saved Justisia version (`artifact`), and a case. */
export type NewEnvelopePreset = { documentId?: string; name?: string; caseId?: string; artifact?: { id: string; version: number } };

export function NewEnvelope({ clientId, preset }: { clientId: string; preset: NewEnvelopePreset }) {
  const client = useQuery(capabilityQuery('k5_crm_get_client', { clientId }));
  const vault = useCapabilityQuery('k5_vault_list_cases', {});
  const [manage, setManage] = useState<PortalManage | null>(null);
  const [portalError, setPortalError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const encoded = encodeURIComponent(clientId);
    void portalGet(`/api/client-portal/manage?clientId=${encoded}`, portalManageDto, controller.signal)
      .then(value => { setManage(value); setPortalError(''); })
      .catch(cause => { if (!controller.signal.aborted) setPortalError(cause instanceof Error ? cause.message : 'Não foi possível carregar os documentos do cliente.'); });
    return () => controller.abort();
  }, [clientId, attempt]);

  const data = client.data?.client ?? null;
  const failure = (!data && client.error) ? queryErrorMessage(client.error, 'Não foi possível carregar o cliente.') : portalError;
  const back = <BackLink href={`${clientHref(clientId)}?portal=documentos`}>{data?.name ?? 'Cliente'}</BackLink>;
  const shell = (children: React.ReactNode) => <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-8 px-4 pt-[18px] pb-16 md:gap-10 md:px-10 md:pt-10">
    {data && <CanvasMeta title={`Pedir assinatura, ${data.name}`} subject={{ kind: 'module', slug: 'office', title: data.name }} />}
    <div className="flex flex-col gap-3">{back}<h1 className={viewTitle}>Pedir assinatura</h1></div>
    {children}
  </div>;

  if (failure) return shell(<div className="flex flex-wrap items-center gap-3"><p role="alert" className="text-[13.5px] text-destructive">{failure}</p>
    <Button variant="outline" onClick={() => { void client.refetch(); setAttempt(value => value + 1); }}>Tentar novamente</Button></div>);
  if (!data || !manage) return shell(<RowsLoading label="Carregando os documentos do cliente" rows={3} />);

  const cases: PortalCase[] = data.caseIds.map(id => ({ id, name: vault.data?.cases.find(item => item.id === id)?.name ?? 'Caso sem nome' }));
  return shell(<NewEnvelopeForm clientId={clientId} clientName={data.name} clientEmail={data.email ?? ''} manage={manage} cases={cases} preset={preset} />);
}

function NewEnvelopeForm({ clientId, clientName, clientEmail, manage, cases, preset }: {
  clientId: string; clientName: string; clientEmail: string; manage: PortalManage; cases: PortalCase[]; preset: NewEnvelopePreset;
}) {
  const id = useId();
  const router = useRouter();
  // A PDF or a Justisia version chosen elsewhere starts chosen, by the name it came with; a Justisia version
  // may be older than the document's last one.
  const [chosen, setChosen] = useState<ChosenSource | null>(() => preset.artifact ? {
    kind: 'artifact', id: preset.artifact.id, version: preset.artifact.version,
    name: manage.artifacts.find(item => item.id === preset.artifact!.id)?.title ?? preset.name ?? 'Documento da Justisia',
    title: manage.artifacts.find(item => item.id === preset.artifact!.id)?.title ?? preset.name ?? 'Documento da Justisia',
  } : preset.documentId ? { kind: 'vault', id: preset.documentId, name: preset.name ?? 'PDF escolhido no Cofre', title: stripPdf(preset.name ?? '') } : null);
  const [title, setTitle] = useState(() => chosen?.title ?? '');
  const [caseId, setCaseId] = useState(knownCase(cases, preset.caseId) || (cases.length === 1 ? cases[0].id : ''));
  const [deadline, setDeadline] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const titleField = useRef<HTMLInputElement>(null);
  // When the form opened: the deadline's floor, an hour ahead, and what counts as past.
  const [openedAt] = useState(() => Date.now());
  useEffect(() => { if (preset.documentId || preset.artifact) titleField.current?.focus(); }, [preset.documentId, preset.artifact]);

  const access = manage.access?.state === 'active' ? manage.access : null;
  const pastDeadline = deadline !== null && Date.parse(deadline) <= openedAt;

  function choose(next: ChosenSource) {
    setChosen(next); setError('');
    if (next.title) setTitle(next.title);
  }

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (!chosen || !title.trim() || pastDeadline || pending) return;
    setPending(true); setError('');
    const source = chosen.kind === 'vault' ? { kind: chosen.kind, documentId: chosen.id }
      : chosen.kind === 'portal' ? { kind: chosen.kind, fileId: chosen.id }
      : chosen.kind === 'proposal' ? { kind: chosen.kind, quoteId: chosen.id, version: chosen.version ?? 1 }
      : { kind: chosen.kind, artifactId: chosen.id, version: chosen.version ?? 1 };
    try {
      const envelope = await envelopeCall('/api/sign/envelopes', envelopeSummaryDto, json('POST', {
        title: title.trim(), clientId, caseId: caseId || null, expiresAt: deadline, portalAccessId: access?.id ?? null, source,
      }));
      router.push(envelopeHref(clientId, envelope.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível criar o envelope.');
      setPending(false);
    }
  }

  return <div className="grid min-w-0 gap-10 md:grid-cols-[minmax(0,1fr)_280px] md:items-start md:gap-14">
    <form noValidate className="flex min-w-0 flex-col gap-8" onSubmit={event => void create(event)}>
      <section aria-labelledby={`${id}-doc`} className="flex flex-col gap-4">
        <h2 id={`${id}-doc`} className="font-heading text-[20px] tracking-[-0.015em]">Documento</h2>
        <SourcePicker clientId={clientId} cases={cases} uploadCaseId={caseId} chosen={chosen} onChoose={choose} disabled={pending}
          initialKind={chosen?.kind ?? 'vault'} />
      </section>

      <section aria-label="Detalhes" className="grid gap-4 sm:grid-cols-2">
        <Labeled label="Título que os signatários veem" htmlFor={`${id}-title`} className="sm:col-span-2">
          <Input ref={titleField} id={`${id}-title`} className="max-md:h-11" maxLength={200} value={title} disabled={pending} aria-invalid={chosen && !title.trim() ? true : undefined} onChange={event => setTitle(event.target.value)} />
        </Labeled>
        {cases.length > 0 && <Labeled label="Caso (opcional)" htmlFor={`${id}-case`}>
          <CaseSelect id={`${id}-case`} cases={cases} value={caseId} disabled={pending} onChange={setCaseId} />
        </Labeled>}
        <Labeled label="Prazo para assinar (opcional)" htmlFor={`${id}-deadline`}>
          <Input id={`${id}-deadline`} type="datetime-local" className="max-md:h-11" value={toLocalInput(deadline)} disabled={pending}
            min={toLocalInput(new Date(openedAt + 3_600_000).toISOString())} aria-invalid={pastDeadline || undefined}
            onChange={event => setDeadline(fromLocalInput(event.target.value))} />
        </Labeled>
        {pastDeadline && <p role="alert" className="text-[13px] text-destructive sm:col-span-2">O prazo precisa estar no futuro.</p>}
      </section>

      <section aria-label="Cliente" className="flex flex-col gap-1.5 rounded-lg bg-canvas px-4 py-3.5">
        <p className="text-[14px]"><span className="font-medium">{clientName}</span> <span className="text-muted-foreground">entra como primeiro signatário.</span></p>
        {access ? <StatusText tone="success" className="text-[13px]">Assina no portal do cliente, com o acesso de {access.email}</StatusText>
          : clientEmail ? <StatusText tone="warning" className="text-[13px]">Sem portal ativo: recebe um link em {clientEmail} e confirma com um código</StatusText>
          : <StatusText tone="danger" className="text-[13px]">Sem portal ativo nem e-mail no cadastro: inclua o e-mail do cliente na próxima etapa</StatusText>}
      </section>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="lg" disabled={pending || !chosen || !title.trim() || pastDeadline} className="[&_svg]:size-4">
            {pending && <CircleNotchIcon aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}{pending ? 'Preparando o PDF…' : 'Continuar'}
          </Button>
          <span className="text-[13px] text-muted-foreground">Nada é enviado ainda. O rascunho se salva sozinho.</span>
        </div>
        {error && <p role="alert" className="flex items-start gap-2 text-[13.5px] text-destructive"><WarningCircleIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{error}</p>}
      </div>
    </form>

    {/* What comes next, drawn as the three steps of the editor. */}
    <aside aria-label="Como funciona" className="flex flex-col gap-5 rounded-4xl bg-canvas px-5 py-6 md:sticky md:top-6">
      <h2 className="text-[13px] text-muted-foreground">Como funciona</h2>
      <ol className="flex flex-col gap-5">
        {[
          { icon: FilePdfIcon, title: 'Escolha o PDF', text: 'Uma cópia fica no envelope. O original não muda.', tone: 'text-signer-1 bg-signer-1/10' },
          { icon: UsersThreeIcon, title: 'Quem assina', text: 'O cliente e quem mais precisar, na ordem que você definir.', tone: 'text-signer-2 bg-signer-2/10' },
          { icon: PencilLineIcon, title: 'Onde assina', text: 'Marque no PDF os campos de cada pessoa.', tone: 'text-signer-3 bg-signer-3/10' },
          { icon: PaperPlaneTiltIcon, title: 'Envie e acompanhe', text: 'O PDF final sai com o selo da Justisia e um certificado.', tone: 'text-signer-4 bg-signer-4/10' },
        ].map((step, index) => <li key={step.title} className="grid grid-cols-[36px_minmax(0,1fr)] gap-3">
          <span aria-hidden="true" className={cn('grid size-9 place-items-center rounded-full', step.tone)}><step.icon className="size-[18px]" /></span>
          <span className="flex min-w-0 flex-col gap-0.5"><span className="text-[14px] font-medium"><span className="sr-only">{index + 1}. </span>{step.title}</span>
            <span className="text-[13px] leading-relaxed text-muted-foreground">{step.text}</span></span>
        </li>)}
      </ol>
    </aside>
  </div>;
}


function Labeled({ label, htmlFor, className, children }: { label: string; htmlFor: string; className?: string; children: React.ReactNode }) {
  return <div className={cn('flex min-w-0 flex-col gap-1.5', className)}><label htmlFor={htmlFor} className="text-xs text-muted-foreground">{label}</label>{children}</div>;
}
