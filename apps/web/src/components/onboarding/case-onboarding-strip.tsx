'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRightIcon, CheckCircleIcon, CircleNotchIcon, XIcon } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { caseHref } from '@/components/shell/modules';
import { checklistCopy, checklistHref, type ChecklistStep, type OnboardingState, type OnboardingUpdate } from '@/lib/onboarding-checklist';
import { useWorkspaceQuery } from '@/lib/query/workspace-query';

/**
 * Compact, dismissible onboarding strip for Casos (/app/vault and /app/vault/cases/[id]).
 * Surfaces only the next actionable step from the shared `/api/onboarding` checklist without
 * cluttering the screen, and vanishes once completed or dismissed.
 */
export function CaseOnboardingStrip({
  context,
  caseId,
}: {
  context: 'vault' | 'case';
  caseId?: string;
}) {
  const state = useWorkspaceQuery<OnboardingState>(['onboarding'], '/api/onboarding');
  const [busy, setBusy] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const checklist = state.data?.checklist;

  if (!checklist || collapsed) return null;

  const nextStep: ChecklistStep | undefined = checklist.steps.find(
    step => step.state === 'pending' || step.state === 'processing',
  );
  if (!nextStep) return null;

  const completed = checklist.steps.filter(step => step.state === 'done').length;
  const copy = checklistCopy[nextStep.id];
  const resolvedCaseId = caseId ?? checklist.caseId;
  const targetHref = checklistHref(nextStep.id, {
    caseHref: resolvedCaseId ? caseHref(resolvedCaseId) : null,
    artifactId: checklist.artifactId,
  });

  // Inside a case, don't link back to the same case when the user is already here to upload or draft.
  const alreadyOnTarget = context === 'case' && (nextStep.id === 'case_docs' || nextStep.id === 'agent_draft');

  async function send(change: OnboardingUpdate) {
    setBusy(true);
    try {
      const response = await fetch('/api/onboarding', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(change),
      });
      if (response.ok) await state.refetch();
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside
      aria-label="Guia de primeiros passos"
      className="mx-4 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-brand-soft px-3.5 py-2.5 text-[13px] md:mx-6"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        {nextStep.state === 'processing' ? (
          <CircleNotchIcon className="size-4 shrink-0 animate-spin text-brand-ink motion-reduce:animate-none" aria-hidden="true" />
        ) : (
          <CheckCircleIcon className="size-4 shrink-0 text-brand-ink" aria-hidden="true" />
        )}
        <div className="min-w-0 flex-1">
          <span className="font-medium text-foreground">
            Primeiros passos ({completed}/{checklist.steps.length}): {copy.title}
          </span>
          <span className="ml-1.5 text-muted-foreground">
            {nextStep.state === 'processing' ? 'Processando o documento no Cofre…' : copy.shortHint}
          </span>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {!alreadyOnTarget && (
          <Button asChild size="sm" variant="default" className="h-7 rounded-full px-3 text-[12.5px]">
            <Link href={targetHref}>
              {copy.action}
              <ArrowRightIcon className="size-3.5" aria-hidden="true" />
            </Link>
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() => void send({ skip: nextStep.id })}
          className="h-7 px-2 text-[12.5px] text-muted-foreground"
        >
          Pular
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={busy}
          aria-label="Dispensar guia de primeiros passos"
          onClick={() => { setCollapsed(true); void send({ dismiss: true }); }}
          className="h-7 px-2 text-[12.5px] text-muted-foreground"
        >
          <XIcon className="size-3.5" aria-hidden="true" />
        </Button>
      </div>
    </aside>
  );
}
