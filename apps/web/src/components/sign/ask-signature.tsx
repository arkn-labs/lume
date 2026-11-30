'use client';
import Link from 'next/link';
import { useDeferredValue, useId, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@/components/lume/canvas-navigation';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { MagnifyingGlassIcon } from '@/components/ui/icons';
import { newEnvelopeHref } from '@k5/contracts/office-routes';
import { capabilityQuery, queryErrorMessage, useCapabilityQuery } from '@/lib/query/workspace-query';
import { cn } from '@/lib/utils';

/*
 * "Pedir assinatura" from a place that is not a client: the case header and the Sig editor. A case with
 * one client goes straight to the new envelope with the case (and the source) chosen; with several the
 * office picks which. A document with no case, or a case with no client, lets the office search any
 * client (`anyClient`), or says how to link one.
 */

type Client = { id: string; name: string };
export type AskSignature = {
  /** The case the envelope starts on, whose clients are offered first. */
  caseId?: string | null;
  /** What else the new envelope starts on (`sig` and `versao`, or `documento` and `nome`). */
  params?: Record<string, string>;
  /** What the dialog says it is for: the document's or the case's name. */
  subject: string;
  /** Without a client on the case, search all the office's clients. */
  anyClient?: boolean;
};

export function useAskSignature() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [ask, setAsk] = useState<(AskSignature & { clients: Client[] }) | null>(null);
  const [failure, setFailure] = useState('');
  const [open, setOpen] = useState(false);
  const href = (request: AskSignature, clientId: string) =>
    newEnvelopeHref(clientId, { ...request.params, ...(request.caseId ? { caso: request.caseId } : {}) });

  async function start(request: AskSignature) {
    setFailure('');
    let clients: Client[] = [];
    if (request.caseId) {
      try {
        const listed = await queryClient.fetchQuery(capabilityQuery('k5_crm_list_clients', { caseId: request.caseId, limit: 20 }));
        clients = listed.clients.map(client => ({ id: client.id, name: client.name }));
      } catch (error) {
        if (!request.anyClient) setFailure(queryErrorMessage(error, 'Não foi possível carregar os clientes do caso.'));
      }
      if (clients.length === 1) { router.push(href(request, clients[0].id)); return; }
    }
    setAsk({ ...request, clients });
    setOpen(true);
  }

  const searching = Boolean(ask && !ask.clients.length && ask.anyClient);
  const dialog = <Dialog open={open} onOpenChange={setOpen}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Pedir assinatura de quem?</DialogTitle>
        <DialogDescription className="break-words">{ask?.subject}</DialogDescription>
      </DialogHeader>
      {failure ? <p role="alert" className="text-[13.5px] text-destructive">{failure}</p>
        : !ask ? null
        : ask.clients.length ? <ClientList clients={ask.clients} href={client => href(ask, client)} onPick={() => setOpen(false)} />
        : searching ? <ClientSearch href={client => href(ask, client)} onPick={() => setOpen(false)} />
        : <p className="text-[14px] text-muted-foreground">Nenhum cliente ligado a este caso. Ligue o caso na ficha do cliente, em Editar cliente.</p>}
    </DialogContent>
  </Dialog>;
  return { start, dialog };
}

function ClientList({ clients, href, onPick }: { clients: Client[]; href: (clientId: string) => string; onPick: () => void }) {
  return <ul className="-mx-2 flex flex-col">{clients.map(client => <li key={client.id}>
    <Link href={href(client.id)} onClick={onPick}
      className={cn('flex min-h-11 items-center rounded-md px-2 text-[14.5px] outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring')}>{client.name}</Link>
  </li>)}</ul>;
}

/** Any client of the office, by name: the document is not tied to one yet. */
function ClientSearch({ href, onPick }: { href: (clientId: string) => string; onPick: () => void }) {
  const id = useId();
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query.trim());
  const list = useCapabilityQuery('k5_crm_list_clients', { ...(deferred ? { query: deferred } : {}), limit: 20 });
  const clients = list.data?.clients.filter(client => client.stage !== 'archived').map(client => ({ id: client.id, name: client.name })) ?? null;
  return <div className="flex flex-col gap-3">
    <p className="text-[13.5px] text-muted-foreground">Este documento não está num caso com cliente. Escolha o cliente que assina primeiro.</p>
    <label htmlFor={`${id}-q`} className="sr-only">Buscar cliente</label>
    <div className="relative">
      <MagnifyingGlassIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input id={`${id}-q`} autoFocus value={query} onChange={event => setQuery(event.target.value)} placeholder="Nome do cliente" className="pl-9 max-md:h-11" autoComplete="off" />
    </div>
    <div aria-live="polite" className="max-h-[320px] overflow-y-auto">
      {list.error ? <p role="alert" className="text-[13.5px] text-destructive">{queryErrorMessage(list.error, 'Não foi possível carregar os clientes.')}</p>
        : !clients ? <p role="status" className="text-[13px] text-muted-foreground">Carregando os clientes…</p>
        : !clients.length ? <p className="text-[13.5px] text-muted-foreground">{deferred ? 'Nenhum cliente com esse nome.' : 'O escritório ainda não tem clientes.'}</p>
        : <ClientList clients={clients} href={href} onPick={onPick} />}
    </div>
  </div>;
}
