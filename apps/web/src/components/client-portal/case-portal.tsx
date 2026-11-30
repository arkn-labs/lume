'use client';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { portalManageDto } from '@/lib/client-portal/contracts';
import { portalWorkDto } from '@/lib/client-portal/work-contracts';
import { capabilityQuery, CapabilityRequestError, queryErrorMessage, useCapabilityQuery, WORKSPACE_KEY } from '@/lib/query/workspace-query';
import { clientHref, envelopeHref, newEnvelopeHref } from '@k5/contracts/office-routes';
import { envelopeProgress } from '@/components/sign/envelope-list';
import { envelopeState, listEnvelopes, stateWords } from '@/components/sign/office-envelope';
import type { VaultDocument } from '@/lib/vault';
import { StatusText, type StatusTone } from '@/components/canvas/canvas-controls';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Hint } from '@/components/ui/tooltip';
import { FileIcon, FilePdfIcon, PencilLineIcon, PlusIcon, EnvelopeSimpleIcon, UploadSimpleIcon, type AppIcon } from '@/components/ui/icons';
import { useRouter } from '@/components/lume/canvas-navigation';
import { cn } from '@/lib/utils';
import { portalGet, whenLabel } from './client';

type CaseClient = { id: string; name: string };
type Row = { key: string; icon: AppIcon; title: string; status: { text: string; tone: StatusTone }; at: string; href: string; client: string };

const SHOWN = 6;
// What needs the lawyer first, then what waits with the client, then what is done.
const rank: Record<StatusTone, number> = { danger: 0, warning: 1, lume: 1, muted: 2, success: 3 };

/** The clients linked to a case (`crm_client_case`). A person who cannot list clients sees none. */
export function useCaseClients(caseId: string | null) {
  const query = useCapabilityQuery('k5_crm_list_clients', { caseId, limit: 20 }, { enabled: Boolean(caseId) });
  const forbidden = query.error instanceof CapabilityRequestError && query.error.code === 'FORBIDDEN';
  const clients: CaseClient[] | null = forbidden ? [] : query.data ? query.data.clients.map(client => ({ id: client.id, name: client.name })) : null;
  return { clients, error: forbidden || !query.error ? '' : queryErrorMessage(query.error, 'Não foi possível carregar os clientes do caso.'), retry: () => void query.refetch() };
}

const portalHref = (clientId: string, tab: 'pendencias' | 'documentos', params: Record<string, string> = {}) =>
  `${clientHref(clientId)}?${new URLSearchParams({ portal: tab, ...params })}`;

/**
 * "Com o cliente" in the case's column: the portal requests, signature envelopes, old simple
 * acceptances and files of this case, for
 * every client linked to it, each with its state in color and when. A row opens the client's page on
 * the portal tab or the envelope. "+" asks for a document or a signature with this case set. Nothing shows while the case
 * has no client.
 */
export function CasePortal({ caseId, section }: {
  caseId: string;
  section: (props: { title: string; action?: ReactNode; children: ReactNode }) => ReactNode;
}) {
  const { clients, error: clientsError, retry } = useCaseClients(caseId);
  const [all, setAll] = useState(false);
  const portals = useQueries({
    queries: (clients ?? []).map(client => ({
      queryKey: [...WORKSPACE_KEY, 'route', 'case-portal', client.id],
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const encoded = encodeURIComponent(client.id);
        const [manage, work, envelopes] = await Promise.all([
          portalGet(`/api/client-portal/manage?clientId=${encoded}`, portalManageDto, signal),
          portalGet(`/api/client-portal/manage/${encoded}/work`, portalWorkDto, signal),
          // An office without envelopes (or a refusal) leaves the rest of the column as it was.
          listEnvelopes(client.id, signal).then(list => list.items).catch(() => []),
        ]);
        return { manage, work, envelopes };
      },
    })),
  });

  if (clientsError) return section({ title: 'Com o cliente', children: <Failure error={clientsError} retry={retry} /> });
  if (!clients || !clients.length) return null;

  const several = clients.length > 1;
  const failed = portals.find(portal => portal.error);
  const loading = portals.some(portal => !portal.data && !portal.error);
  const rows: Row[] = [];
  portals.forEach((portal, index) => {
    const client = clients[index];
    if (!portal.data) return;
    const { manage, work, envelopes } = portal.data;
    for (const envelope of envelopes) if (envelope.caseId === caseId && envelope.status !== 'voided') {
      const words = stateWords[envelopeState(envelope.status, envelope.finalization)];
      rows.push({
        key: `envelope:${envelope.id}`, icon: EnvelopeSimpleIcon, title: envelope.title, client: client.name, href: envelopeHref(client.id, envelope.id),
        status: { text: envelope.status === 'sent' || envelope.status === 'in_progress' ? `${words.text}, ${envelopeProgress(envelope)}` : words.text, tone: words.tone },
        at: envelope.completedAt ?? envelope.sentAt ?? envelope.createdAt,
      });
    }
    for (const task of work.tasks) if (task.caseId === caseId && task.state !== 'cancelled') rows.push({
      key: `task:${task.id}`, icon: UploadSimpleIcon, title: task.title, client: client.name, href: portalHref(client.id, 'pendencias'),
      status: task.reviewState === 'accepted' ? { text: 'Aceito', tone: 'success' }
        : task.state === 'done' ? { text: 'Enviado para revisão', tone: 'warning' }
        : task.reviewState === 'returned' ? { text: 'Devolvido', tone: 'danger' }
        : task.overdue ? { text: 'Atrasado', tone: 'danger' } : { text: 'Com o cliente', tone: 'muted' },
      at: task.doneAt ?? task.createdAt,
    });
    for (const signature of work.signatures) if (signature.caseId === caseId && signature.state !== 'cancelled') rows.push({
      key: `signature:${signature.id}`, icon: PencilLineIcon, title: signature.title, client: client.name, href: portalHref(client.id, 'documentos'),
      status: signature.state === 'signed' ? { text: 'Aceite simples, assinado', tone: 'success' } : { text: signature.firstViewedAt ? 'Aceite simples, aberto' : 'Aceite simples, falta assinar', tone: 'warning' },
      at: signature.signedAt ?? signature.firstViewedAt ?? signature.requestedAt,
    });
    // A file sent for a request shows with the request; a signed PDF with its signature.
    const signing = new Set(work.signatures.map(signature => signature.fileId));
    for (const file of manage.files) if (file.caseId === caseId && !file.taskId && !signing.has(file.id)) rows.push({
      key: `file:${file.id}`, icon: file.mimeType === 'application/pdf' ? FilePdfIcon : FileIcon, title: file.name, client: client.name, href: portalHref(client.id, 'documentos'),
      status: file.kind === 'published' ? { text: 'Publicado', tone: 'muted' } : { text: file.kind === 'proof' ? 'Comprovante recebido' : 'Recebido', tone: 'success' },
      at: file.createdAt,
    });
  });
  rows.sort((a, b) => rank[a.status.tone] - rank[b.status.tone] || b.at.localeCompare(a.at));
  const shown = all ? rows : rows.slice(0, SHOWN);

  const ask = (client: CaseClient) => portalHref(client.id, 'pendencias', { caso: caseId, arquivo: '1' });
  const sign = (client: CaseClient) => newEnvelopeHref(client.id, { caso: caseId });
  // "+" asks the client for a document or prepares an envelope, with this case set.
  const add = <DropdownMenu modal={false}>
    <Hint label="Pedir ao cliente"><DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label="Pedir ao cliente"><PlusIcon aria-hidden="true" className="size-4" /></Button></DropdownMenuTrigger></Hint>
    <DropdownMenuContent align="end">{clients.flatMap(client => [
      <DropdownMenuItem key={`sign:${client.id}`} asChild><Link href={sign(client)}>{several ? `Pedir assinatura a ${client.name}` : 'Pedir assinatura'}</Link></DropdownMenuItem>,
      <DropdownMenuItem key={`ask:${client.id}`} asChild><Link href={ask(client)}>{several ? `Pedir documento a ${client.name}` : 'Pedir documento'}</Link></DropdownMenuItem>,
    ])}</DropdownMenuContent>
  </DropdownMenu>;

  return section({ title: 'Com o cliente', action: add, children: <>
    {failed ? <Failure error={failed.error instanceof Error ? failed.error.message : 'Não foi possível carregar o portal.'} retry={() => portals.forEach(portal => void portal.refetch())} />
      : loading && !rows.length ? <p role="status" className="text-[13px] text-muted-foreground">Carregando o portal…</p>
      : !rows.length ? <p className="text-[13px] text-muted-foreground">Nada com o cliente neste caso.</p>
      : <ul className="flex flex-col">{shown.map(row => <li key={row.key} className="relative -mx-2 flex min-h-11 min-w-0 items-center gap-2.5 rounded-md px-2 py-1 transition-colors duration-150 ease-(--ease) hover:bg-accent">
        <row.icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <span className="flex min-w-0 flex-1 flex-col">
          <Link href={row.href} className="truncate text-[13.5px] outline-none after:absolute after:inset-0 focus-visible:after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring"
            aria-label={`${row.title}, ${row.status.text}${several ? `, ${row.client}` : ''}`}>{row.title}</Link>
          <span className="flex min-w-0 gap-x-1.5 text-[12.5px]">
            <StatusText tone={row.status.tone} className="shrink-0 font-medium">{row.status.text}</StatusText>
            <span className="truncate text-muted-foreground" suppressHydrationWarning>{whenLabel(row.at)}{several ? `, ${row.client}` : ''}</span>
          </span>
        </span>
      </li>)}</ul>}
    {rows.length > SHOWN && <button type="button" onClick={() => setAll(value => !value)} className="self-start rounded-full px-1 text-[13px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11">{all ? 'Mostrar menos' : `Ver todos os ${rows.length}`}</button>}
  </> });
}

function Failure({ error, retry }: { error: string; retry: () => void }) {
  return <div className="flex flex-wrap items-center gap-2"><p role="alert" className="text-[13px] text-destructive">{error}</p><Button variant="ghost" size="sm" onClick={retry}>Tentar novamente</Button></div>;
}

/** A Cofre PDF that can go to the portal: it belongs to a case, whose clients receive it. */
export const portalReady = (document: VaultDocument) => Boolean(document.caseId) && document.mimeType === 'application/pdf' && document.status !== 'failed';

/**
 * "Enviar ao portal" and "Pedir assinatura" on a Cofre PDF: the client's Documentos (to publish) or a new envelope (to sign) opens with
 * the PDF and its case chosen. With several clients on the case it asks which; with none it says so.
 * `start` goes in the file's "⋯"; `dialog` is rendered beside the menu, which closes on select.
 */
export function usePortalSend() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [choice, setChoice] = useState<{ document: VaultDocument; sign: boolean; clients: CaseClient[] } | null>(null);
  const [failure, setFailure] = useState('');
  const [open, setOpen] = useState(false);
  // Signing prepares an envelope on the PDF; sending only publishes it in the portal.
  const href = (document: VaultDocument, sign: boolean, clientId: string) => sign
    ? newEnvelopeHref(clientId, { documento: document.id, nome: document.name, caso: document.caseId ?? '' })
    : portalHref(clientId, 'documentos', { documento: document.id, nome: document.name, caso: document.caseId ?? '', assinar: 'nao' });

  async function start(document: VaultDocument, sign: boolean) {
    if (!document.caseId) return;
    setFailure('');
    try {
      const { clients } = await queryClient.fetchQuery(capabilityQuery('k5_crm_list_clients', { caseId: document.caseId, limit: 20 }));
      if (clients.length === 1) { router.push(href(document, sign, clients[0].id)); return; }
      setChoice({ document, sign, clients: clients.map(client => ({ id: client.id, name: client.name })) });
    } catch (error) {
      setChoice({ document, sign, clients: [] });
      setFailure(queryErrorMessage(error, 'Não foi possível carregar os clientes do caso.'));
    }
    setOpen(true);
  }

  const dialog = <Dialog open={open} onOpenChange={setOpen}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{choice?.sign ? 'Pedir assinatura de quem?' : 'Enviar a quem?'}</DialogTitle>
        <DialogDescription className="break-words">{choice?.document.name}</DialogDescription>
      </DialogHeader>
      {failure ? <p role="alert" className="text-[13.5px] text-destructive">{failure}</p>
        : !choice?.clients.length ? <p className="text-[14px] text-muted-foreground">Nenhum cliente ligado a este caso. Ligue o caso na ficha do cliente, em Editar cliente.</p>
        : <ul className="-mx-2 flex flex-col">{choice.clients.map(client => <li key={client.id}>
          <Link href={href(choice.document, choice.sign, client.id)} onClick={() => setOpen(false)}
            className={cn('flex min-h-11 items-center rounded-md px-2 text-[14.5px] outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring')}>{client.name}</Link>
        </li>)}</ul>}
    </DialogContent>
  </Dialog>;
  return { start, dialog };
}
