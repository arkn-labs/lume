'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { StatusText, type StatusTone } from '@/components/canvas/canvas-controls';
import { CanvasSection } from '@/components/canvas/canvas-page';
import { AiDataNoticeContent } from '@/components/legal-gate';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { CaretDownIcon, CircleNotchIcon } from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/skeleton';
import { publicationTriageResponse, type PublicationTriage } from '@/lib/judicial/triage-http';
import { instant } from '@k5/contracts/case-labels';

type Item = PublicationTriage['items'][number];
type State =
  | { kind: 'loading' }
  | { kind: 'ready'; data: PublicationTriage; saving: boolean }
  | { kind: 'denied' | 'error'; message: string };

const sectionTitle = 'Triagem de publicações';
const itemStatus: Record<Item['status'], { label: string; tone: StatusTone }> = {
  prepared: { label: 'Providência preparada', tone: 'lume' },
  no_action: { label: 'Sem providência', tone: 'muted' },
  needs_review: { label: 'Precisa da sua decisão', tone: 'warning' },
};
const blockedModule = 'A triagem exige acesso ao módulo Processos.';
const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'America/Sao_Paulo' });

export function PublicationTriageUnavailable({ external }: { external: boolean }) {
  return (
    <CanvasSection title={sectionTitle}>
      <p className="text-sm text-muted-foreground">
        {external ? 'Só a pessoa responsável pelo caso pode acessar a própria triagem.' : blockedModule}
      </p>
    </CanvasSection>
  );
}

export function CasePublicationTriage({ caseId }: { caseId: string }) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [requiresNotice, setRequiresNotice] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const request = useRef<AbortController | null>(null);
  const url = `/api/cases/${encodeURIComponent(caseId)}/publication-triage`;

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
        const message = response.status === 401 ? 'Entre novamente para consultar a triagem.'
          : body?.code === 'MODULE_LOCKED' ? blockedModule
          : 'A triagem não está disponível neste caso. Confira seu acesso e a permissão do Sig no menu do caso.';
        setState({ kind: 'denied', message });
        return;
      }
      if (!response.ok) throw new Error('Publication triage request failed');
      const data = publicationTriageResponse.parse(await response.json());
      if (!controller.signal.aborted) setState({ kind: 'ready', data, saving: false });
    } catch {
      if (!controller.signal.aborted) setState({ kind: 'error', message: enabled !== undefined
        ? 'Não foi possível confirmar a alteração. Consulte o estado atual antes de tentar de novo.'
        : 'Não foi possível carregar a triagem de publicações.' });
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
  return (
    <div className="flex min-w-0 flex-col gap-8 md:gap-14">
      <CanvasSection title={sectionTitle}>
        {state.kind === 'loading' && (
          <div role="status" className="space-y-3">
            <span className="sr-only">Carregando triagem de publicações…</span>
            <Skeleton aria-hidden="true" className="h-5 w-40 max-w-full" />
            <Skeleton aria-hidden="true" className="h-11 w-full max-w-md" />
          </div>
        )}
        {(state.kind === 'denied' || state.kind === 'error') && (
          <div className="flex flex-col items-start gap-3">
            <p role="alert" className="max-w-[56ch] text-sm text-muted-foreground">{state.message}</p>
            <Button type="button" variant="outline" onClick={reload}>Tentar novamente</Button>
          </div>
        )}
        {state.kind === 'ready' && (
          <>
            <div className="max-w-[56ch] space-y-2 text-[15px] leading-relaxed text-muted-foreground">
              <p>Ative para o Sig analisar novas publicações acompanhadas neste caso, quando a fonte permitir. Só você vê as entregas.</p>
              <p>A triagem não altera a coleta, não autoriza o envio de minutas a terceiros, não protocola e não registra prazos. A publicação não confirma a intimação nem o vencimento.</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button ref={toggle} type="button" variant={state.data.enabled ? 'outline' : 'default'} aria-disabled={state.saving}
                onClick={() => {
                  if (request.current) return;
                  if (noticeRequiredToActivate) setNoticeOpen(true);
                  else {
                    setState({ kind: 'ready', data: state.data, saving: true });
                    void run(!state.data.enabled);
                  }
                }}>
                {state.saving && <CircleNotchIcon className="animate-spin motion-reduce:animate-none" />}
                {state.data.enabled ? 'Pausar triagem' : noticeRequiredToActivate ? 'Ler aviso de IA' : 'Ativar triagem'}
              </Button>
              <p role="status" className="text-[13px]">
                <StatusText tone={state.data.enabled && !state.saving ? 'success' : 'muted'}>
                  {state.saving ? 'Salvando…' : state.data.enabled ? 'Triagem ativa' : 'Triagem pausada'}
                </StatusText>
              </p>
            </div>
          </>
        )}
      </CanvasSection>
      {state.kind === 'ready' && !state.saving && (
        <CanvasSection title="Suas entregas" action={
          <Button type="button" variant="ghost" size="sm" onClick={reload}>
            Atualizar
          </Button>
        }>
          {state.data.items.length === 0 ? (
            <p className="text-sm text-muted-foreground">{state.data.enabled
              ? 'As análises de novas publicações autorizadas aparecem aqui.'
              : 'Nenhuma entrega ainda. Ative a triagem para analisar novas publicações autorizadas.'}</p>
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
            <DialogDescription>Leia o aviso para poder ativar a triagem. O aceite não ativa a triagem.</DialogDescription>
          </DialogHeader>
          <AiDataNoticeContent triage onAccepted={() => { setNoticeOpen(false); setRequiresNotice(false); }} />
        </DialogContent>
      </Dialog>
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
          {date && <span className="text-[13px] tabular-nums text-muted-foreground">Triado em <time dateTime={date.toISOString()}>{dateFormat.format(date)}</time></span>}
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
          <dt className="mb-1 font-medium">Recomendação do Sig</dt>
          <dd className="max-w-[68ch] whitespace-pre-wrap">{item.recommendation}</dd>
        </div>
        {item.preparedText && (
          <div>
            <dt className="mb-1 font-medium">Minuta para conferência</dt>
            <dd className="max-w-[68ch] font-serif whitespace-pre-wrap">{item.preparedText}</dd>
          </div>
        )}
      </dl>
    </details>
  );
}
