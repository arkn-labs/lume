'use client';

import { useRef, useState } from 'react';
import { CheckCircleIcon, CircleDashedIcon, CircleIcon, CircleNotchIcon } from '@/components/ui/icons';
import { SegmentedBar, StatusText } from '@/components/canvas/canvas-controls';
import { CanvasRow, CanvasSection } from '@/components/canvas/canvas-page';
import { caseHref } from '@/components/shell/modules';
import { Button } from '@/components/ui/button';
import { checklistCopy, checklistHref, type ChecklistStep, type OnboardingState, type OnboardingUpdate } from '@/lib/onboarding-checklist';
import { useWorkspaceQuery } from '@/lib/query/workspace-query';

const icons = { pending: <CircleIcon />, processing: <CircleNotchIcon />, done: <CheckCircleIcon className="text-success" />, skipped: <CircleDashedIcon /> };
const statuses = { pending: undefined, processing: 'Processando o documento…', done: undefined, skipped: 'Pulado' };

/**
 * Primeiros passos: the office's most common path as a short list on Início. Each step ticks itself
 * when its record exists; the person can skip a step or dismiss the list, and either choice is kept
 * on the account. The list leaves for good once every step is done or skipped.
 */
export function FirstSteps() {
  const state = useWorkspaceQuery<OnboardingState>(['onboarding'], '/api/onboarding');
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState('');
  const [notice, setNotice] = useState('');
  const list = useRef<HTMLOListElement>(null);
  const checklist = state.data?.checklist;

  async function update(change: OnboardingUpdate, done: string) {
    setBusy('skip' in change ? change.skip : 'dismiss'); setFailure(''); setNotice('');
    try {
      const response = await fetch('/api/onboarding', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(change) });
      if (!response.ok) throw new Error();
      await state.refetch();
      setNotice(done);
      // The control that was pressed is gone: keep the focus in the list, or on the page once it closes.
      if ('skip' in change && list.current?.isConnected) list.current.focus();
      else document.getElementById('main-content')?.focus();
    } catch {
      setFailure('Não foi possível salvar sua escolha. Tente novamente.');
    } finally { setBusy(null); }
  }

  // The live region stays mounted after the list leaves, so its last message is still read.
  const announcer = <p aria-live="polite" className="sr-only">{notice}</p>;
  if (!checklist) return announcer;
  const completed = checklist.steps.filter(step => step.state === 'done').length;
  const href = (step: ChecklistStep) => checklistHref(step.id, checklist.caseId ? caseHref(checklist.caseId) : null);

  return (<>
    {announcer}
    <CanvasSection title="Primeiros passos" label="Primeiros passos"
      action={<Button variant="ghost" size="sm" aria-busy={busy === 'dismiss'} disabled={busy !== null}
        onClick={() => void update({ dismiss: true }, 'Primeiros passos dispensados.')}>Dispensar</Button>}>
      <div className="flex flex-col gap-1.5">
        <SegmentedBar units label={`${completed} de ${checklist.steps.length} passos concluídos`}
          parts={[{ value: completed, tone: 'success' }, { value: checklist.steps.length - completed, tone: 'muted' }]} />
        <StatusText tone="success" className="text-[13px]">{completed} de {checklist.steps.length} concluídos</StatusText>
      </div>
      <ol ref={list} tabIndex={-1} aria-label="Passos" className="flex flex-col gap-0.5 outline-none">
        {checklist.steps.map(step => {
          const copy = checklistCopy[step.id];
          const done = step.state === 'done';
          return (
            <li key={step.id} className="flex min-w-0 items-center gap-2">
              <CanvasRow className="min-w-0 flex-1" stacked={!done} icon={icons[step.state]} title={done ? <span className="font-normal text-muted-foreground">{copy.title}</span> : copy.title} detail={done ? undefined : copy.detail}
                status={statuses[step.state]} href={step.state === 'done' ? undefined : href(step)}
                label={step.state === 'done' ? undefined : `${copy.action}: ${copy.title}`} />
              {step.state === 'pending' && <Button variant="ghost" size="sm" className="shrink-0 text-muted-foreground"
                aria-label={`Pular: ${copy.title}`} aria-busy={busy === step.id} disabled={busy !== null}
                onClick={() => void update({ skip: step.id }, `Passo pulado: ${copy.title}.`)}>Pular</Button>}
            </li>
          );
        })}
      </ol>
      {failure && <p role="alert" className="text-sm text-destructive">{failure}</p>}
    </CanvasSection>
  </>);
}
