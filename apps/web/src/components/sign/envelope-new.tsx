'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Chip, StatusText } from '@/components/canvas/canvas-controls';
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
import { portalWorkDto, type PortalWork } from '@/lib/client-portal/work-contracts';
import { clientHref, envelopeHref } from '@/lib/office-routes';
import { capabilityQuery, queryErrorMessage, useCapabilityQuery } from '@/lib/query/workspace-query';
import { cn } from '@/lib/utils';
import { envelopeCall, envelopeSummaryDto, fromLocalInput, json, toLocalInput } from './office-envelope';

/*
 * "Pedir assinatura": the first step of an envelope, before there is one. The office picks the PDF
 * (a Cofre PDF of the client's cases, a saved Justisia document or a PDF already in the portal), the
 * title the signers see, the case and an optional deadline. Creating it makes a draft, and the page
 * moves to the draft's editor, where the signers and the fields are set.
 */

type Kind = 'vault' | 'artifact' | 'portal';
const kinds: [Kind, string][] = [['vault', 'Cofre'], ['artifact', 'Documento da Justisia'], ['portal', 'PDF do portal']];
/** Where the page starts: a Cofre PDF (`documentId`, `name`) or a saved Justisia version (`artifact`), and a case. */
export type NewEnvelopePreset = { documentId?: string; name?: string; caseId?: string; artifact?: { id: string; version: number } };

const stripPdf = (name: string) => name.replace(/\.pdf$/i, '');

export function NewEnvelope({ clientId, preset }: { clientId: string; preset: NewEnvelopePreset }) {
  const client = useQuery(capabilityQuery('k5_crm_get_client', { clientId }));
  const vault = useCapabilityQuery('k5_vault_list_cases', {});
  const [portal, setPortal] = useState<{ manage: PortalManage; work: PortalWork } | null>(null);
  const [portalError, setPortalError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const encoded = encodeURIComponent(clientId);
    void Promise.all([
      portalGet(`/api/client-portal/manage?clientId=${encoded}`, portalManageDto, controller.signal),
      portalGet(`/api/client-portal/manage/${encoded}/work`, portalWorkDto, controller.signal),
    ]).then(([manage, work]) => { setPortal({ manage, work }); setPortalError(''); })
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
  if (!data || !portal) return shell(<RowsLoading label="Carregando os documentos do cliente" rows={3} />);

  const cases: PortalCase[] = data.caseIds.map(id => ({ id, name: vault.data?.cases.find(item => item.id === id)?.name ?? 'Caso sem nome' }));
  return shell(<NewEnvelopeForm clientId={clientId} clientName={data.name} clientEmail={data.email ?? ''} portal={portal} cases={cases} preset={preset} />);
}

function NewEnvelopeForm({ clientId, clientName, clientEmail, portal, cases, preset }: {
  clientId: string; clientName: string; clientEmail: string; portal: { manage: PortalManage; work: PortalWork }; cases: PortalCase[]; preset: NewEnvelopePreset;
}) {
  const id = useId();
  const router = useRouter();
  const { manage, work } = portal;
  // A Cofre PDF chosen elsewhere may be older than the 50 the list holds: it shows by the name it came with.
  const vaultItems = preset.documentId && !work.vaultDocuments.some(item => item.id === preset.documentId)
    ? [{ id: preset.documentId, name: preset.name ?? 'PDF escolhido no Cofre' }, ...work.vaultDocuments] : work.vaultDocuments;
  // A Justisia version chosen in the editor: the version asked for, which may be older than the document's last one.
  const chosenArtifact = preset.artifact ? {
    id: preset.artifact.id, version: preset.artifact.version,
    title: manage.artifacts.find(item => item.id === preset.artifact!.id)?.title ?? preset.name ?? 'Documento da Justisia',
  } : null;
  const artifacts = chosenArtifact ? [chosenArtifact, ...manage.artifacts.filter(item => item.id !== chosenArtifact.id)] : manage.artifacts;
  const published = manage.files.filter(file => file.kind === 'published' && file.mimeType === 'application/pdf');
  const lists: Record<Kind, { id: string; label: string; title: string }[]> = {
    vault: vaultItems.map(item => ({ id: item.id, label: item.name, title: stripPdf(item.name) })),
    artifact: artifacts.map(item => ({ id: item.id, label: `${item.title}, versão ${item.version}`, title: item.title })),
    portal: published.map(file => ({ id: file.id, label: file.name, title: stripPdf(file.name) })),
  };
  const [kind, setKind] = useState<Kind>(chosenArtifact ? 'artifact' : 'vault');
  const [itemId, setItemId] = useState(chosenArtifact?.id ?? preset.documentId ?? '');
  const [title, setTitle] = useState(() => chosenArtifact ? chosenArtifact.title
    : preset.documentId ? stripPdf(vaultItems.find(item => item.id === preset.documentId)?.name ?? preset.name ?? '') : '');
  const [caseId, setCaseId] = useState(knownCase(cases, preset.caseId) || (cases.length === 1 ? cases[0].id : ''));
  const [deadline, setDeadline] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const titleField = useRef<HTMLInputElement>(null);
  // When the form opened: the deadline's floor, an hour ahead, and what counts as past.
  const [openedAt] = useState(() => Date.now());
  useEffect(() => { if (preset.documentId || preset.artifact) titleField.current?.focus(); }, [preset.documentId, preset.artifact]);

  const items = lists[kind];
  const chosen = items.find(item => item.id === itemId) ?? null;
  const access = manage.access?.state === 'active' ? manage.access : null;
  const pastDeadline = deadline !== null && Date.parse(deadline) <= openedAt;
  const empty = kind === 'vault' ? 'Nenhum PDF nos casos do cliente' : kind === 'artifact' ? 'Nenhum documento salvo da Justisia' : 'Nenhum PDF publicado no portal';

  function changeKind(next: Kind) { setKind(next); setItemId(''); setError(''); }
  function choose(next: string) {
    setItemId(next); setError('');
    const item = items.find(entry => entry.id === next);
    if (item) setTitle(item.title);
  }

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (!chosen || !title.trim() || pastDeadline || pending) return;
    setPending(true); setError('');
    const artifact = kind === 'artifact' ? artifacts.find(item => item.id === chosen.id) : undefined;
    const source = kind === 'vault' ? { kind, documentId: chosen.id }
      : kind === 'portal' ? { kind, fileId: chosen.id }
      : { kind, artifactId: chosen.id, version: artifact?.version ?? 1 };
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
        <div role="group" aria-label="De onde vem o PDF" className="flex flex-wrap gap-1.5">
          {kinds.map(([value, label]) => <Chip key={value} pressed={kind === value} onClick={() => changeKind(value)}>{label}
            <span className="ml-1 font-mono text-[11.5px] text-muted-foreground">{lists[value].length}</span></Chip>)}
        </div>
        <Labeled label="PDF" htmlFor={`${id}-item`}>
          <select id={`${id}-item`} className={selectClass} value={itemId} disabled={pending || !items.length} onChange={event => choose(event.target.value)}>
            <option value="">{items.length ? 'Escolha um documento' : empty}</option>
            {items.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </Labeled>
        {kind === 'artifact' && <p className="text-[13px] text-muted-foreground">A Justisia gera o PDF da versão salva. O que mudar depois no documento não entra no envelope.</p>}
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

const selectClass = 'h-11 w-full min-w-0 rounded-full border border-input bg-background px-4 pr-8 text-[16px] outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 md:h-9 md:text-[13.5px]';

function Labeled({ label, htmlFor, className, children }: { label: string; htmlFor: string; className?: string; children: React.ReactNode }) {
  return <div className={cn('flex min-w-0 flex-col gap-1.5', className)}><label htmlFor={htmlFor} className="text-xs text-muted-foreground">{label}</label>{children}</div>;
}
