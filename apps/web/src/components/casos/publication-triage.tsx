'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { StatusText, type StatusTone } from '@/components/canvas/canvas-controls';
import { CanvasSection } from '@/components/canvas/canvas-page';
import { AiDataNoticeContent } from '@/components/legal-gate';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { CaretDownIcon, CircleNotchIcon } from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/skeleton';
import { useCaseData } from '@/components/case-collaboration';
import type { JudicialLink } from '@/components/judicial-common';
import { publicationTriageResponse, type PublicationTriage } from '@/lib/judicial/triage-http';
import { instant } from './labels';

/*
 * "Análise de publicações" (formerly "Triagem"), a case tab. While it is on, each new court
 * publication of a process confirmed as linked to this case is read by Justisia in the background
 * (`lib/judicial/jobs/triage-worker.ts`), which writes a summary, what to do and, when it fits, a
 * draft to check. The results are private to the case's owner and listed here, newest first.
 * Nothing is filed, sent or scheduled; deadlines are never computed.
 */

type Item = PublicationTriage['items'][number];
type State =
  | { kind: 'loading' }
  | { kind: 'ready'; data: PublicationTriage; saving: boolean }
  | { kind: 'denied' | 'error'; message: string };

export const publicationAnalysisTitle = 'Análise de publicações';
const itemStatus: Record<Item['status'], { label: string; tone: StatusTone }> = {
  prepared: { label: 'Providência sugerida', tone: 'lume' },
  no_action: { label: 'Nada a fazer', tone: 'muted' },
  needs_review: { label: 'Confira nos autos', tone: 'warning' },
};
const blockedModule = 'A análise de publicações faz parte do módulo Processos, que não está aberto para o seu escritório.';
const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'America/Sao_Paulo' });

export function PublicationTriageUnavailable({ external }: { external: boolean }) {
  return (
    <CanvasSection title={publicationAnalysisTitle}>
      <p className="text-sm text-muted-foreground">
        {external ? 'Só a pessoa responsável pelo caso usa a análise de publicações.' : blockedModule}
      </p>
    </CanvasSection>
  );
}

export function CasePublicationTriage({ caseId, onShowProcesses, onShowPolicy }: { caseId: string; onShowProcesses: () => void; onShowPolicy: () => void }) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [requiresNotice, setRequiresNotice] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const request = useRef<AbortController | null>(null);
  const url = `/api/cases/${encodeURIComponent(caseId)}/publication-triage`;
  // The same read as the process line under the case's title, so it comes from the cache.
  const links = useCaseData<{ links: JudicialLink[] }>(`/api/judicial/links?caseId=${encodeURIComponent(caseId)}&limit=20`);
  const linked = links.data?.links.some(link => link.status === 'active' && link.confirmation === 'confirmed' && link.cnjNumber);
  // The same read as "Permissão da Justisia" in the case's menu: switching it there shows here at once.
  const policy = useCaseData<{ enabled: boolean }>(`/api/cases/${caseId}/policy`);

  const run = useCallback(async (enabled?: boolean) => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    try {
      const response = await fetch(url, {
        cache: 'no-store',
        signal: controller.signal,
        ...(enabled !== undefined && {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled }),
        }),
      });
      if (enabled === true && response.status === 428) {
        const body = await response.json().catch(() => null);
        if (controller.signal.aborted) return;
        if (body?.code === 'AI_NOTICE_REQUIRED') {
          setRequiresNotice(true);
          setNoticeOpen(true);
          setState({ kind: 'ready', data: { enabled: false, items: [] }, saving: false });
          return;
        }
      }
      if (response.status === 401 || response.status === 403 || response.status === 404) {
        const body = await response.json().catch(() => null);
        if (controller.signal.aborted) return;
        const message = response.status === 401 ? 'Entre novamente para ver a análise de publicações.'
          : body?.code === 'MODULE_LOCKED' ? blockedModule
          : 'A análise de publicações não está disponível neste caso. Confira se a Justisia está permitida em "Permissão da Justisia", no menu do caso.';
        setState({ kind: 'denied', message });
        return;
      }
      if (!response.ok) throw new Error('Publication triage request failed');
      const data = publicationTriageResponse.parse(await response.json());
      if (!controller.signal.aborted) setState({ kind: 'ready', data, saving: false });
    } catch {
      if (!controller.signal.aborted) setState({ kind: 'error', message: enabled !== undefined
        ? 'Não foi possível salvar a mudança. Atualize a página para ver se a análise está ligada antes de tentar de novo.'
        : 'Não foi possível carregar a análise de publicações.' });
    } finally {
      if (request.current === controller) request.current = null;
    }
  }, [url]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void run();
    });
    return () => {
      active = false;
      request.current?.abort();
      request.current = null;
    };
  }, [run]);

  function reload() {
    if (request.current) return;
    setState({ kind: 'loading' });
    void run();
  }

  const noticeRequiredToActivate = requiresNotice && state.kind === 'ready' && !state.data.enabled;
  const enabled = state.kind === 'ready' && state.data.enabled;
  return (
    <div className="flex min-w-0 flex-col gap-8 md:gap-14">
      <CanvasSection title={publicationAnalysisTitle}>
        <div className="max-w-[56ch] space-y-2 text-[15px] leading-relaxed text-pretty text-muted-foreground">
          <p>Quando sair uma publicação nova de um processo vinculado a este caso, a Justisia lê o texto e deixa aqui um resumo, o que fazer e, quando couber, uma minuta para você conferir.</p>
          <p>Ela não lança prazos nem protocola nada. Confira a intimação e o prazo nos autos.</p>
        </div>
        {state.kind === 'loading' && (
          <div role="status" className="space-y-3">
            <span className="sr-only">Carregando a análise de publicações…</span>
            <Skeleton aria-hidden="true" className="h-9 w-40 max-w-full rounded-full" />
          </div>
        )}
        {(state.kind === 'denied' || state.kind === 'error') && (
          <div className="flex flex-col items-start gap-3">
            <p role="alert" className="max-w-[56ch] text-sm text-muted-foreground">{state.message}</p>
            <Button type="button" variant="outline" onClick={reload}>Tentar novamente</Button>
          </div>
        )}
        {state.kind === 'ready' && (
          <div className="flex flex-col items-start gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <Button ref={toggle} type="button" variant={enabled ? 'outline' : 'default'} aria-disabled={state.saving}
                onClick={() => {
                  if (request.current) return;
                  if (noticeRequiredToActivate) setNoticeOpen(true);
                  else {
                    setState({ kind: 'ready', data: state.data, saving: true });
                    void run(!state.data.enabled);
                  }
                }}>
                {state.saving && <CircleNotchIcon className="animate-spin motion-reduce:animate-none" />}
                {enabled ? 'Pausar a análise' : noticeRequiredToActivate ? 'Ler o aviso de IA' : 'Ligar a análise'}
              </Button>
              <p role="status" className="text-[13.5px] text-muted-foreground">
                {state.saving ? 'Salvando…' : enabled ? 'Ligada. Vale para as publicações que chegarem a partir de agora.' : 'Desligada.'}
              </p>
            </div>
            {policy.data && !policy.data.enabled ? (
              <Missing text="A Justisia não está permitida neste caso, então não lê as publicações dele." action="Permissão da Justisia" onAction={onShowPolicy} />
            ) : links.data && !linked && (
              <Missing text="Nenhum processo confirmado está vinculado a este caso, então nenhuma publicação chega para analisar." action="Processos vinculados" onAction={onShowProcesses} />
            )}
          </div>
        )}
      </CanvasSection>
      {state.kind === 'ready' && !state.saving && (enabled || state.data.items.length > 0) && (
        <CanvasSection title="Análises" action={
          <Button type="button" variant="outline" size="sm" onClick={reload}>
            Atualizar
          </Button>
        }>
          {state.data.items.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhuma publicação nova chegou desde que a análise foi ligada. Cada uma aparece aqui, a mais recente primeiro.</p>
          ) : (
            <ul role="list" className="flex min-w-0 flex-col gap-1">
              {state.data.items.map(item => <li key={item.id}><TriageItem item={item} /></li>)}
            </ul>
          )}
        </CanvasSection>
      )}
      <Dialog open={noticeOpen} onOpenChange={setNoticeOpen}>
        <DialogContent onCloseAutoFocus={(event) => {
          if (toggle.current) {
            event.preventDefault();
            toggle.current.focus();
          }
        }}>
          <DialogHeader>
            <DialogTitle>Aviso de uso de inteligência artificial</DialogTitle>
            <DialogDescription>Leia o aviso para ligar a análise. Aceitar o aviso não liga a análise.</DialogDescription>
          </DialogHeader>
          <AiDataNoticeContent triage onAccepted={() => { setNoticeOpen(false); setRequiresNotice(false); }} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** What keeps publications from reaching the analysis, with the place that fixes it. */
function Missing({ text, action, onAction }: { text: string; action: string; onAction: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="max-w-[56ch] text-[13.5px]"><StatusText tone="warning">{text}</StatusText></p>
      <Button type="button" variant="outline" onClick={onAction}>{action}</Button>
    </div>
  );
}

function TriageItem({ item }: { item: Item }) {
  const status = itemStatus[item.status];
  const date = instant(item.createdAt);
  return (
    <details className="group min-w-0">
      <summary className="grid min-h-11 cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 rounded-md px-3 py-2 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 space-y-1">
          <StatusText tone={status.tone} className="mr-2 text-[13px]">{status.label}</StatusText>
          {date && <span className="text-[13px] tabular-nums text-muted-foreground">Analisada em <time dateTime={date.toISOString()}>{dateFormat.format(date)}</time></span>}
          <span className="line-clamp-2 text-sm [overflow-wrap:anywhere] group-open:line-clamp-none">{item.summary}</span>
        </span>
        <CaretDownIcon className="size-4 text-muted-foreground group-open:rotate-180" />
      </summary>
      <dl className="space-y-4 px-3 pt-3 pb-5 text-sm leading-relaxed [overflow-wrap:anywhere]">
        <div>
          <dt className="mb-1 font-medium">Trecho da publicação</dt>
          <dd><blockquote className="max-w-[68ch] font-serif whitespace-pre-wrap text-muted-foreground">{item.sourceExcerpt}</blockquote></dd>
        </div>
        <div>
          <dt className="mb-1 font-medium">O que fazer</dt>
          <dd className="max-w-[68ch] whitespace-pre-wrap">{item.recommendation}</dd>
        </div>
        {item.preparedText && (
          <div>
            <dt className="mb-1 font-medium">Minuta para conferir</dt>
            <dd className="max-w-[68ch] font-serif whitespace-pre-wrap">{item.preparedText}</dd>
          </div>
        )}
      </dl>
    </details>
  );
}
