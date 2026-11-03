import { z } from 'zod';
import { calendarHref, officeHref } from '@k5/contracts/office-routes';
import { tutorialStepIds } from '@/lib/onboarding';

/**
 * The first steps on Início: the office's most common path, in order. A step is done when its record
 * exists in the office, so nothing is ticked by hand and the list reads the same on every device.
 */
export const checklistStepIds = ['client', 'case', 'lume', 'task'] as const;
export type ChecklistStepId = (typeof checklistStepIds)[number];
/** `processing`: the case has documents, none ready yet for the Lume to read. */
export type ChecklistStepState = 'pending' | 'processing' | 'done' | 'skipped';
export type ChecklistStep = { id: ChecklistStepId; state: ChecklistStepState };
/** `caseId`: the case the Lume step opens, the latest one with a document. */
export type OnboardingChecklist = { steps: ChecklistStep[]; caseId: string | null };
/** `checklist` is null once the person dismissed it or every step is done or skipped. */
export type OnboardingState = { tourStep: string | null; checklist: OnboardingChecklist | null };

export const checklistCopy: Record<ChecklistStepId, { title: string; detail: string; action: string }> = {
  client: { title: 'Cadastre seu primeiro cliente', detail: 'Nome e contato bastam para começar.', action: 'Novo cliente' },
  case: { title: 'Crie um caso e envie um documento', detail: 'No Cofre, abra um caso e envie a petição, o contrato ou outro arquivo.', action: 'Abrir o Cofre' },
  lume: { title: 'Peça ao Lume algo sobre o caso', detail: 'Com o caso aberto, peça um resumo ou os prazos do documento no painel do Lume.', action: 'Abrir o caso' },
  task: { title: 'Crie uma tarefa com prazo', detail: 'Defina o que fazer e até quando. Ela aparece em Para hoje no dia do prazo.', action: 'Nova tarefa' },
};

/** Where each step's work is done. The Lume step opens the case it reads, or the Cofre without one. */
export function checklistHref(id: ChecklistStepId, caseHref: string | null) {
  switch (id) {
    case 'client': return officeHref('clients', { action: 'new' });
    case 'case': return '/app/vault';
    case 'lume': return caseHref ?? '/app/vault';
    case 'task': return calendarHref('tasks', { action: 'new' });
  }
}

/** The tour's saved place: a step id, or that the person left the welcome or finished. */
export const tourStepValue = z.enum([...tutorialStepIds, 'dismissed', 'completed']);

export const onboardingUpdate = z.union([
  z.object({ tour: tourStepValue }).strict(),
  z.object({ skip: z.enum(checklistStepIds) }).strict(),
  z.object({ dismiss: z.literal(true) }).strict(),
]);
export type OnboardingUpdate = z.infer<typeof onboardingUpdate>;
