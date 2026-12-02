'use client';

import { useRef, useState } from 'react';
import { CheckCircleIcon, CircleDashedIcon, CircleIcon, CircleNotchIcon } from '@/components/ui/icons';
import { SegmentedBar, StatusText } from '@/components/canvas/canvas-controls';
import { CanvasRow, CanvasSection } from '@/components/canvas/canvas-page';
import { caseHref } from '@/components/shell/modules';
import { Button } from '@/components/ui/button';
import { checklistCopy, checklistHref, type ChecklistStep, type OnboardingState, type OnboardingUpdate } from '@/lib/onboarding-checklist';
import { useWorkspaceQuery } from '@/lib/query/workspace-query';

const icons = {
  pending: <CircleIcon />,
  processing: <CircleNotchIcon className="animate-spin motion-reduce:animate-none text-brand-ink" />,
  done: <CheckCircleIcon className="text-success" />,
  skipped: <CircleDashedIcon />,
};
const statuses = {
  pending: undefined,
  processing: 'Processando o documento…',
  done: undefined,
  skipped: 'Pulado',
};

/**
 * Primeiros passos: guided 5-step legal workflow on Início (open case -> add docs -> ask Justisia
 * to draft -> verify sources -> export in office branding). Every step ticks itself from database
 * records; any step can be skipped and the whole guide can be dismissed for good.
 */
export function FirstSteps() {
  const state = useWorkspaceQuery<OnboardingState>(['onboarding'], '/api/onboarding');
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState('');
  const [notice, setNotice] = useState('');
  const list = useRef<HTMLOListElement>(null);
  const checklist = state.data?.checklist;

  async function update(change: OnboardingUpdate, done: string) {
    setBusy('skip' in change ? change.skip : 'dismiss');
    setFailure('');
    setNotice('');
    try {
      const response = await fetch('/api/onboarding', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(change),
      });
      if (!response.ok) throw new Error();
      await state.refetch();
      setNotice(done);
      if ('skip' in change && list.current?.isConnected) list.current.focus();
      else document.getElementById('main-content')?.focus();
    } catch {
      setFailure('Não foi possível salvar sua escolha. Tente novamente.');
    } finally {
      setBusy(null);
    }
  }

  const announcer = <p aria-live="polite" className="sr-only">{notice}</p>;
  if (!checklist) return announcer;
  const completed = checklist.steps.filter(step => step.state === 'done').length;
  const targets = {
    caseHref: checklist.caseId ? caseHref(checklist.caseId) : null,
    artifactId: checklist.artifactId,
  };
  const href = (step: ChecklistStep) => checklistHref(step.id, targets);

  return (
    <>
      {announcer}
      <CanvasSection
        title="Primeiros passos"
        label="Primeiros passos"
        action={(
          <Button
            variant="ghost"
            size="sm"
            aria-busy={busy === 'dismiss'}
            disabled={busy !== null}
            onClick={() => void update({ dismiss: true }, 'Primeiros passos dispensados.')}
          >
            Dispensar
          </Button>
        )}
      >
        <div className="flex flex-col gap-1.5">
          <SegmentedBar
            units
            label={`${completed} de ${checklist.steps.length} passos concluídos`}
            parts={[
              { value: completed, tone: 'success' },
              { value: checklist.steps.length - completed, tone: 'muted' },
            ]}
          />
          <StatusText tone="success" className="text-[13px]">
            {completed} de {checklist.steps.length} concluídos
          </StatusText>
        </div>
        <ol ref={list} tabIndex={-1} aria-label="Passos" className="flex flex-col gap-0.5 outline-none">
          {checklist.steps.map(step => {
            const copy = checklistCopy[step.id];
            const done = step.state === 'done';
            return (
              <li key={step.id} className="flex min-w-0 items-center gap-2">
                <CanvasRow
                  className="min-w-0 flex-1"
                  stacked={!done}
                  icon={icons[step.state]}
                  title={done ? <span className="font-normal text-muted-foreground">{copy.title}</span> : copy.title}
                  detail={done ? undefined : copy.detail}
                  status={statuses[step.state]}
                  href={done ? undefined : href(step)}
                  label={done ? undefined : `${copy.action}: ${copy.title}`}
                />
                {(step.state === 'pending' || step.state === 'processing') && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="shrink-0 text-muted-foreground"
                    aria-label={`Pular: ${copy.title}`}
                    aria-busy={busy === step.id}
                    disabled={busy !== null}
                    onClick={() => void update({ skip: step.id }, `Passo pulado: ${copy.title}.`)}
                  >
                    Pular
                  </Button>
                )}
              </li>
            );
          })}
        </ol>
        {failure && <p role="alert" className="text-sm text-destructive">{failure}</p>}
      </CanvasSection>
    </>
  );
}
