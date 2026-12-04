'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { BriefcaseIcon, ScalesIcon, WarningCircleIcon } from '@/components/ui/icons';
import { CanvasTrail } from '@/components/canvas/canvas-controls';
import { CanvasHeader, CanvasPage } from '@/components/canvas/canvas-page';
import { Button } from '@/components/ui/button';
import { requestCapability } from '@/lib/capabilities/http-client';

type Run = { id: string; status: string; progress: number; error: string | null; artifactId: string | null };
export function ResearchDraftStatus({ runId, caseId }: { runId: string; caseId: string | null }) {
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    let running = false;
    let terminal = false;
    let timer: number | undefined;

    const stopPolling = () => {
      if (timer !== undefined) {
        window.clearInterval(timer);
        timer = undefined;
      }
    };

    const load = async () => {
      if (running || cancelled || terminal) return;
      running = true;
      try {
        const response = await requestCapability('k5_runs_get', { runId });
        if (cancelled) return;
        if (response.ok) {
          const nextRun = (response.data as { run: Run }).run;
          setRun(nextRun);
          setError('');
          if (!['queued', 'running'].includes(nextRun.status)) {
            terminal = true;
            stopPolling();
          }
        } else {
          setError(response.error);
          terminal = true;
          stopPolling();
        }
        setLoading(false);
      } finally {
        running = false;
      }
    };

    const startPolling = () => {
      if (terminal || cancelled || timer !== undefined) return;
      timer = window.setInterval(() => {
        if (document.visibilityState === 'visible') void load();
      }, 3000);
    };

    const onVisibilityChange = () => {
      if (cancelled || terminal) return;
      if (document.visibilityState === 'visible') {
        void load();
        startPolling();
      } else {
        stopPolling();
      }
    };

    void load().then(() => {
      if (!cancelled && !terminal && document.visibilityState === 'visible') {
        startPolling();
      }
    });
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      cancelled = true;
      stopPolling();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [runId]);
  const back = caseId ? `/app/vault/cases/${encodeURIComponent(caseId)}?section=references` : '/app/research';
  const state = !run ? null : run.status === 'queued' ? 'Aguardando preparação.' : run.status === 'running' ? `Preparando minuta · ${run.progress}%`
    : run.status === 'completed' ? 'Minuta pronta para revisão.' : run.status === 'failed' ? run.error || 'Não foi possível preparar a minuta.' : 'Preparação interrompida.';
  return <>
    <CanvasTrail back={{ href: back, label: caseId ? 'Caso' : 'Pesquisa' }} icon={caseId ? <BriefcaseIcon /> : <ScalesIcon />} current="Minuta" />
    <CanvasPage>
      <CanvasHeader eyebrow="Pesquisa" title="Minuta" actions={run?.artifactId && <Button asChild><Link href={`/app/documents/${encodeURIComponent(run.artifactId)}`}>Abrir minuta</Link></Button>} />
      {loading && <p role="status" className="text-[13.5px] text-muted-foreground">Carregando minuta…</p>}
      {error && <p role="alert" className="flex gap-2 text-[13.5px] text-destructive"><WarningCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{error}</p>}
      {state && <p aria-live="polite" className="text-[14.5px]">{state}</p>}
    </CanvasPage>
  </>;
}
