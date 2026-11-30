'use client';
import { useCallback, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { viewTitle } from '@/components/canvas/canvas-page';
import { BackLink } from '@/components/agenda-detail';
import { RowsLoading } from '@/components/agenda-rows';
import { CanvasMeta } from '@/components/shell/shell-context';
import { portalGet } from '@/components/client-portal/client';
import { Button } from '@/components/ui/button';
import { portalManageDto } from '@/lib/client-portal/contracts';
import { clientHref } from '@k5/contracts/office-routes';
import { capabilityQuery, queryErrorMessage, useCapabilityQuery } from '@/lib/query/workspace-query';
import { EnvelopeEditor, type PortalSigner } from './envelope-editor';
import { EnvelopeFollow } from './envelope-follow';
import { EnvelopeRequestError, readEnvelope, type EnvelopeDetail } from './office-envelope';

/*
 * The page of one envelope, under its client: the editor while it is a draft, the follow-up after.
 * A draft sent here (or found sent in another tab) turns into the follow-up without a reload.
 */
export function EnvelopeScreen({ clientId, envelopeId }: { clientId: string; envelopeId: string }) {
  const client = useQuery(capabilityQuery('k5_crm_get_client', { clientId }));
  const vault = useCapabilityQuery('k5_vault_list_cases', {});
  const [envelope, setEnvelope] = useState<EnvelopeDetail | null>(null);
  const [portal, setPortal] = useState<PortalSigner | undefined>(undefined);
  const [notice, setNotice] = useState<string | undefined>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([
      readEnvelope(envelopeId, controller.signal),
      // The client's active portal access, for the client signer of a new draft. Without it the client signs by e-mail.
      portalGet(`/api/client-portal/manage?clientId=${encodeURIComponent(clientId)}`, portalManageDto, controller.signal)
        .then(manage => manage.access?.state === 'active' ? { accessId: manage.access.id, email: manage.access.email } : null)
        .catch(() => null),
    ]).then(([detail, access]) => {
      if (detail.clientId !== clientId) throw new EnvelopeRequestError('SIGN_ENVELOPE_NOT_FOUND', 404, 'Envelope não encontrado.');
      setEnvelope(detail); setPortal(access); setError('');
    }).catch(cause => {
      if (controller.signal.aborted) return;
      setError(cause instanceof EnvelopeRequestError && cause.status === 404 ? 'Este envelope não existe mais. Ele pode ter sido um rascunho excluído.'
        : cause instanceof Error ? cause.message : 'Não foi possível abrir o envelope.');
    });
    return () => controller.abort();
  }, [clientId, envelopeId, attempt]);

  const left = useCallback((fresh: EnvelopeDetail, message?: string) => { setEnvelope(fresh); setNotice(message); }, []);
  const data = client.data?.client ?? null;
  const failure = error || ((!data && client.error) ? queryErrorMessage(client.error, 'Não foi possível carregar o cliente.') : '');
  const caseName = envelope?.caseId ? vault.data?.cases.find(item => item.id === envelope.caseId)?.name ?? null : null;
  const cases = (data?.caseIds ?? []).map(id => ({ id, name: vault.data?.cases.find(item => item.id === id)?.name ?? 'Caso sem nome' }));

  if (failure || !envelope || !data || portal === undefined) return <div className="mx-auto flex w-full max-w-[880px] flex-col gap-6 px-4 pt-[18px] pb-16 md:px-12 md:pt-10">
    <BackLink href={`${clientHref(clientId)}?portal=documentos`}>{data?.name ?? 'Cliente'}</BackLink>
    {failure ? <>
      <h1 className={viewTitle}>Envelope indisponível</h1>
      <div className="flex flex-wrap items-center gap-3"><p role="alert" className="text-[13.5px] text-destructive">{failure}</p>
        <Button variant="outline" onClick={() => { setError(''); void client.refetch(); setAttempt(value => value + 1); }}>Tentar novamente</Button></div>
    </> : <RowsLoading label="Carregando o envelope" rows={3} />}
  </div>;

  return <>
    <CanvasMeta title={envelope.title} subject={{ kind: 'module', slug: 'office', title: envelope.title }} />
    {envelope.status === 'draft'
      ? <EnvelopeEditor key={`draft:${envelope.id}`} envelope={envelope} client={{ id: clientId, name: data.name, email: data.email ?? '' }} portal={portal} caseName={caseName} onLeft={left} />
      : <EnvelopeFollow key={`sent:${envelope.id}`} initial={envelope} client={{ id: clientId, name: data.name }} notice={notice} caseName={caseName} cases={cases} />}
  </>;
}
