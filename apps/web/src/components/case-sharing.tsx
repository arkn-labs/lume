'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from './ui/dialog';
import { CollaborationPanel } from './collaboration-panel';
import { CaseLumePolicy } from './case-collaboration';
import { agendaCall } from '@/lib/agenda-client';
import { clientHref, officeHref } from '@/lib/office-routes';

/**
 * "Compartilhar caso": associates on the case, whether the Lume may act in it, and the client portal.
 * Opened from the case's "⋯" menu and from the "+" of Pessoas.
 */
export function CaseShareDialog({ caseId, name, open, onOpenChange }: { caseId: string; name: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [clients, setClients] = useState<{ id: string; name: string }[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!open) return;
    let live = true;
    void agendaCall('k5_crm_list_clients', { caseId, limit: 100 }).then(result => { if (live) { setClients(result.clients.map(({ id, name }) => ({ id, name }))); setError(false); } }).catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, [caseId, open]);
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="lume-menu max-h-[85dvh] overflow-y-auto sm:max-w-xl">
      <DialogHeader><DialogTitle>Compartilhar caso</DialogTitle><DialogDescription>{name}</DialogDescription></DialogHeader>
      <CollaborationPanel caseId={caseId} />
      <p className="border-b py-4 text-sm text-muted-foreground">Conversas com a Justisia e a memória de cada pessoa continuam pessoais.</p>
      <CaseLumePolicy caseId={caseId} />
      <section aria-label="Portal do cliente" className="py-3"><h3 className="font-medium">Portal do cliente</h3><p className="mt-2 text-sm text-muted-foreground">O cliente vê só o que você publicar. O portal é gerenciado separadamente da permissão da Justisia.</p>
        {error ? <p role="alert" className="mt-2 text-sm text-destructive">Não foi possível consultar os seus clientes vinculados. <Link className="underline" href={officeHref('clients')}>Abrir clientes</Link></p> : clients === null ? <p role="status" className="mt-2 text-sm text-muted-foreground">Carregando seus clientes vinculados…</p> : clients.length ? clients.map(client => <Link key={client.id} className="mt-2 flex min-h-11 items-center text-sm underline underline-offset-4" href={clientHref(client.id)}>Gerenciar portal de {client.name}</Link>) : <Link className="mt-2 flex min-h-11 items-center text-sm underline underline-offset-4" href={officeHref('clients')}>Vincular um cliente no seu escritório</Link>}
      </section>
      <Button onClick={() => onOpenChange(false)}>Concluir</Button>
    </DialogContent>
  </Dialog>;
}
