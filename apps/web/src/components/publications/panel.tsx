'use client';

import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { z } from 'zod';
import { BetaLabel } from '@/components/ads/beta-label';
import { CanvasHeader, CanvasPage, CanvasSection } from '@/components/canvas/canvas-page';
import { Field, Pill } from '@/components/canvas/canvas-controls';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CanvasMeta } from '@/components/shell/shell-context';
import { useCanvasActive, useCanvasRevision } from '@/components/lume/canvas-host';
import {
  oabCoverageSchema, oabIdentitySchema, oabJobSchema, oabPublicationPageSchema,
  oabSearchInputSchema, oabStateSchema, oabWatchSchema, ufSchema,
  type OabJob, type OabPublication, type OabState, type OabWatch,
} from '@/lib/judicial/oab-contracts';
import { formatDate, formatDateTime } from '@/components/judicial-common';
import { localDate } from '@/lib/calendar-days';
import { jsonRequest, publicationCall } from './client';

const searchResult = oabPublicationPageSchema.extend({ job: oabJobSchema, coverage: oabCoverageSchema });
const resultPage = oabPublicationPageSchema.extend({ job: oabJobSchema.optional(), coverage: oabCoverageSchema.optional() });
type ResultPage = z.infer<typeof resultPage>;
type Selection = { kind: 'search'; id: string; label: string } | { kind: 'watch'; id: string; label: string };
const jobLabels: Record<OabJob['status'], string> = {
  queued: 'Aguardando coleta', running: 'Consultando DJEN', completed: 'Consulta concluída',
  failed: 'Falha na consulta', cancelled: 'Consulta cancelada', quarantined: 'Resposta da fonte precisa de revisão',
};
const watchLabels: Record<OabWatch['status'], string> = { active: 'Ativo', paused: 'Pausado', suspended: 'Suspenso', cancelled: 'Encerrado' };
const sourceLabels = {
  missing: 'O DJEN ainda não foi configurado neste ambiente.', disabled: 'O DJEN está desativado neste ambiente.',
  live_disabled: 'O acesso ao DJEN está desativado neste ambiente.', permission_required: 'A configuração de uso do DJEN precisa ser concluída pela administração.',
};
const waiting = (job: OabJob | null | undefined) => job?.status === 'queued' || job?.status === 'running';
const registration = (value: { oabNumber: string; uf: string }) => `OAB ${value.oabNumber}/${value.uf}`;
const message = (cause: unknown) => cause instanceof Error ? cause.message : 'Não foi possível concluir. Tente novamente.';
function recentPeriod() {
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - 6);
  return { from: localDate(start), to: localDate(end) };
}

export function PublicationsPanel() {
  const id = useId(), active = useCanvasActive(), canvasRevision = useCanvasRevision();
  const [state, setState] = useState<OabState | null>(null);
  const [oabNumber, setOabNumber] = useState('');
  const [uf, setUf] = useState('SP');
  const [period, setPeriod] = useState(recentPeriod);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [results, setResults] = useState<ResultPage | null>(null);
  const [error, setError] = useState('');
  const [resultError, setResultError] = useState('');
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [revision, setRevision] = useState(0);

  const loadState = useCallback(async (signal?: AbortSignal) => {
    const value = await publicationCall('oab/state', oabStateSchema, { signal });
    if (!signal?.aborted) setState(value);
  }, []);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const load = () => {
      if (document.visibilityState !== 'visible') return;
      void loadState(controller.signal).catch(cause => { if (!controller.signal.aborted) setError(message(cause)); });
    };
    const start = window.setTimeout(load, 0);
    const interval = window.setInterval(load, 30_000);
    return () => { controller.abort(); window.clearTimeout(start); window.clearInterval(interval); };
  }, [active, canvasRevision, revision, loadState]);

  const selectedWatch = selection?.kind === 'watch' ? state?.watches.find(watch => watch.id === selection.id) : undefined;
  const currentJob = selection?.kind === 'search' ? results?.job : selectedWatch?.latestJob;
  const pending = waiting(currentJob);
  useEffect(() => {
    if (!active || !selection || expanded) return;
    const controller = new AbortController();
    const load = () => {
      if (document.visibilityState !== 'visible') return;
      const path = selection.kind === 'search' ? `oab/search/${encodeURIComponent(selection.id)}` : `oab/watches/${encodeURIComponent(selection.id)}/publications`;
      void publicationCall(path, selection.kind === 'search' ? searchResult : resultPage, { signal: controller.signal }).then(value => {
        if (!controller.signal.aborted) { setResults(value); setResultError(''); }
      }).catch(cause => { if (!controller.signal.aborted) setResultError(message(cause)); });
    };
    const start = window.setTimeout(load, 0);
    const interval = selection.kind === 'watch' || pending ? window.setInterval(load, pending ? 5_000 : 30_000) : undefined;
    return () => { controller.abort(); window.clearTimeout(start); window.clearInterval(interval); };
  }, [active, selection, pending, expanded, revision, canvasRevision]);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = oabSearchInputSchema.safeParse({ oabNumber, uf, ...period, idempotencyKey: crypto.randomUUID() });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? 'Confira a OAB e o período.'); return; }
    setBusy(true); setError('');
    try {
      const value = await publicationCall('oab/search', z.object({ job: oabJobSchema, created: z.boolean() }), jsonRequest('POST', parsed.data));
      setResults({ publications: [], nextCursor: null, job: value.job, coverage: value.job.coverage });
      setExpanded(false); setResultError(''); setSelection({ kind: 'search', id: value.job.id, label: registration(parsed.data) });
    } catch (cause) { setError(message(cause)); }
    finally { setBusy(false); }
  }
  async function monitor() {
    const parsed = oabIdentitySchema.safeParse({ oabNumber, uf });
    if (!parsed.success) { setError('Informe a OAB e a UF para acompanhar.'); return; }
    setBusy(true); setError('');
    try {
      const value = await publicationCall('oab/watches', z.object({ watch: oabWatchSchema, created: z.boolean() }), jsonRequest('POST', parsed.data));
      await loadState();
      setExpanded(false); setResults(null); setResultError(''); setSelection({ kind: 'watch', id: value.watch.id, label: registration(value.watch) });
    } catch (cause) { setError(message(cause)); }
    finally { setBusy(false); }
  }
  async function change(watch: OabWatch, status: 'active' | 'paused' | 'cancelled') {
    setBusy(true); setError('');
    try {
      await publicationCall(`oab/watches/${encodeURIComponent(watch.id)}`, z.object({ watch: oabWatchSchema }), jsonRequest('PATCH', { status, version: watch.version }));
      await loadState(); setRevision(value => value + 1);
    } catch (cause) { setError(message(cause)); await loadState().catch(() => undefined); }
    finally { setBusy(false); }
  }
  async function more() {
    if (!selection || !results?.nextCursor) return;
    setBusy(true); setExpanded(true); setResultError('');
    const path = selection.kind === 'search' ? `oab/search/${encodeURIComponent(selection.id)}` : `oab/watches/${encodeURIComponent(selection.id)}/publications`;
    try {
      const page = await publicationCall(`${path}?cursor=${encodeURIComponent(results.nextCursor)}`, resultPage);
      setResults(previous => previous ? { ...page, publications: [...previous.publications, ...page.publications] } : page);
    } catch (cause) { setResultError(message(cause)); }
    finally { setBusy(false); }
  }
  const available = state?.source.kind === 'available';
  return <CanvasPage>
    <CanvasMeta title="Processos" subject={{ kind: 'module', slug: 'publications', title: 'Processos' }} />
    <CanvasHeader eyebrow="Diário de Justiça Eletrônico Nacional · CNJ" title={<span className="inline-flex flex-wrap items-center gap-3">Processos<BetaLabel /></span>} />
    <p className="max-w-[68ch] text-sm leading-relaxed text-muted-foreground">Busque publicações e acompanhe novas ocorrências pela OAB. Esta consulta cobre o DJEN; carteira histórica e andamentos completos ficam fora desta etapa. Confira os prazos na fonte oficial.</p>
    {error && <p role="alert" className="text-sm text-destructive">{error} <Button variant="ghost" className="max-md:h-11" onClick={() => { setError(''); setRevision(value => value + 1); }}>Tentar novamente</Button></p>}
    {!state && !error && <p role="status" className="text-sm text-muted-foreground">Carregando acompanhamentos…</p>}
    {state?.source.kind === 'unavailable' && <p role="status" className="text-sm text-muted-foreground">{sourceLabels[state.source.reason]} Os resultados já coletados continuam disponíveis.</p>}
    <CanvasSection title="Consultar publicações">
      <form onSubmit={search} className="flex flex-col gap-4">
        <div className="grid grid-cols-[minmax(0,1fr)_100px] gap-3 md:max-w-sm">
          <Field label="Número da OAB" htmlFor={`${id}-oab`}><Input id={`${id}-oab`} value={oabNumber} maxLength={20} autoComplete="off" placeholder="Número e letra, se houver" className="max-md:h-11" onChange={event => setOabNumber(event.target.value)} required /></Field>
          <Field label="UF da OAB" htmlFor={`${id}-uf`}><Select value={uf} onValueChange={setUf}><SelectTrigger id={`${id}-uf`} className="w-full"><SelectValue /></SelectTrigger><SelectContent>{ufSchema.options.map(value => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></Field>
        </div>
        <div className="grid grid-cols-2 gap-3 md:max-w-sm">
          <Field label="Disponibilizada de" htmlFor={`${id}-from`}><Input id={`${id}-from`} type="date" className="max-md:h-11" value={period.from} onChange={event => setPeriod(value => ({ ...value, from: event.target.value }))} required /></Field>
          <Field label="Até" htmlFor={`${id}-to`}><Input id={`${id}-to`} type="date" className="max-md:h-11" value={period.to} onChange={event => setPeriod(value => ({ ...value, to: event.target.value }))} required /></Field>
        </div>
        <p className="text-xs text-muted-foreground">Até 31 dias por busca. O acompanhamento verifica novas publicações periodicamente, mesmo com o Lume fechado.</p>
        <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy || !available} className="max-md:h-11">Buscar publicações</Button><Button type="button" variant="outline" disabled={busy || !available} className="max-md:h-11" onClick={() => void monitor()}>Ativar acompanhamento</Button></div>
      </form>
    </CanvasSection>
    <CanvasSection title="OABs acompanhadas">
      {state && state.watches.filter(watch => watch.status !== 'cancelled').length === 0 && <p className="text-sm text-muted-foreground">Nenhuma OAB acompanhada. Informe a inscrição acima e ative o acompanhamento.</p>}
      <div className="flex flex-col divide-y divide-border">{state?.watches.filter(watch => watch.status !== 'cancelled').map(watch => <div key={watch.id} className="flex flex-wrap items-start gap-3 py-3">
        <div className="flex min-w-0 flex-1 basis-52 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2"><button disabled={busy} className="min-h-11 rounded-sm text-left text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50 md:min-h-8" onClick={() => { setExpanded(false); setResults(null); setResultError(''); setSelection({ kind: 'watch', id: watch.id, label: registration(watch) }); }}>{registration(watch)}</button><Pill>{watchLabels[watch.status]}</Pill></div>
          <p className="text-xs text-muted-foreground">{watch.lastSuccessAt ? `Última coleta: ${formatDateTime(watch.lastSuccessAt)}` : 'Nenhuma coleta concluída.'}</p>
          {watch.status === 'active' && <p className="text-xs text-muted-foreground">Próxima verificação: {formatDateTime(new Date(watch.nextRunAt).toISOString())}</p>}
          {watch.latestJob && <p className="text-xs text-muted-foreground">{jobLabels[watch.latestJob.status]}{watch.latestJob.errorMessage ? `: ${watch.latestJob.errorMessage}` : ''}</p>}
          {watch.suspendedReason && <p className="text-xs text-muted-foreground">{watch.suspendedReason}</p>}
        </div>
        <div className="flex flex-wrap gap-1"><Button variant="ghost" disabled={busy || (!available && watch.status !== 'active')} className="max-md:h-11" aria-label={`${watch.status === 'active' ? 'Pausar' : 'Retomar'} ${registration(watch)}`} onClick={() => void change(watch, watch.status === 'active' ? 'paused' : 'active')}>{watch.status === 'active' ? 'Pausar' : 'Retomar'}</Button><Button variant="ghost" disabled={busy} className="max-md:h-11" aria-label={`Encerrar ${registration(watch)}`} onClick={() => void change(watch, 'cancelled')}>Encerrar</Button></div>
      </div>)}</div>
    </CanvasSection>
    {selection && <CanvasSection title={`Publicações · ${selection.label}`} action={<Button variant="ghost" disabled={busy} className="max-md:h-11" onClick={() => { setExpanded(false); setRevision(value => value + 1); }}>Atualizar resultados</Button>}>
      {currentJob && <p role="status" className="text-sm text-muted-foreground">{jobLabels[currentJob.status]} · {formatDate(currentJob.coverage.from)} a {formatDate(currentJob.coverage.to)}{currentJob.coverage.totalReported !== null ? ` · ${currentJob.coverage.totalReported} resultado(s) informado(s) pela fonte` : ''}</p>}
      {currentJob?.errorMessage && <p role="alert" className="text-sm text-destructive">{currentJob.errorMessage}</p>}
      {currentJob && !currentJob.coverage.complete && !pending && <p className="text-sm text-muted-foreground">Cobertura incompleta. Os resultados abaixo não representam todo o período consultado.</p>}
      {currentJob && currentJob.coverage.rejected > 0 && <p className="text-sm text-muted-foreground">{currentJob.coverage.rejected} registro(s) da fonte não puderam ser interpretados.</p>}
      {resultError && <p role="alert" className="text-sm text-destructive">{resultError}</p>}
      {!results && !resultError && <p role="status" className="text-sm text-muted-foreground">Carregando publicações…</p>}
      {results?.publications.length === 0 && <p className="text-sm text-muted-foreground">{pending ? 'Aguarde a conclusão da coleta para conferir os resultados.' : currentJob?.coverage.complete ? 'Nenhuma publicação encontrada neste período.' : 'Nenhuma publicação carregada para este acompanhamento.'}</p>}
      <div className="flex flex-col divide-y divide-border">{results?.publications.map(publication => <Publication key={publication.id} publication={publication} />)}</div>
      {results?.nextCursor && <Button variant="outline" disabled={busy} className="self-start max-md:h-11" onClick={() => void more()}>Carregar mais publicações</Button>}
    </CanvasSection>}
  </CanvasPage>;
}

function Publication({ publication }: { publication: OabPublication }) {
  return <article className="flex min-w-0 flex-col gap-2 py-4">
    <div className="flex flex-wrap items-center gap-2"><h3 className="break-all font-mono text-sm font-medium">{publication.cnjNumber || 'Processo não informado pela fonte'}</h3>{publication.revisionKind !== 'original' && <Pill>{publication.revisionKind === 'errata' ? 'Errata' : 'Republicação'}</Pill>}</div>
    <p className="text-xs text-muted-foreground">{publication.courtName} · Disponibilização: {formatDate(publication.madeAvailableOn)}{publication.publishedOn ? ` · Publicação: ${formatDate(publication.publishedOn)}` : ''}</p>
    <details><summary className="min-h-11 cursor-pointer rounded-sm py-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring md:min-h-8 md:py-1.5">Ler publicação</summary><p className="max-w-[72ch] py-2 text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">{publication.body}</p></details>
    <p className="text-xs text-muted-foreground">Coletada em {formatDateTime(publication.collectedAt)} · Fonte: DJEN/CNJ</p>
  </article>;
}
