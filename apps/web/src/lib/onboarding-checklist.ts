import { z } from 'zod';
import { tutorialStepIds } from '@/lib/onboarding';

/** Multi-step full-page onboarding wizard steps (/app/onboarding). */
export const wizardSteps = ['welcome', 'office', 'materials'] as const;
export type WizardStep = (typeof wizardSteps)[number];

/**
 * Guided first-steps checklist on Início and Casos: the core legal workflow from opening a case
 * through exporting a finished document in the office's letterhead/branding. Every step ticks
 * itself from real database records, and each step (or the whole list) can be skipped at any time.
 */
export const checklistStepIds = [
  'case_open',
  'case_docs',
  'agent_draft',
  'verify_sources',
  'export_branded',
] as const;
export type ChecklistStepId = (typeof checklistStepIds)[number];

/** `processing`: case documents were uploaded, none ready yet for Justisia to read. */
export type ChecklistStepState = 'pending' | 'processing' | 'done' | 'skipped';
export type ChecklistStep = { id: ChecklistStepId; state: ChecklistStepState };

export type OnboardingChecklist = {
  steps: ChecklistStep[];
  /** Latest case (preferring one with ready documents) for deep-linking. */
  caseId: string | null;
  /** Latest drafted/document artifact for deep-linking to review & export. */
  artifactId: string | null;
};

/** `checklist` is null once the person dismissed it or every step is done or skipped. */
export type OnboardingState = {
  tourStep: string | null;
  wizardStep: WizardStep | null;
  wizardDone: boolean;
  checklist: OnboardingChecklist | null;
};

export const checklistCopy: Record<ChecklistStepId, { title: string; detail: string; action: string; shortHint: string }> = {
  case_open: {
    title: 'Abrir seu primeiro caso',
    detail: 'Crie um caso no Cofre para organizar documentos, prazos e peças.',
    action: 'Criar caso',
    shortHint: 'Crie seu primeiro caso para começar o fluxo.',
  },
  case_docs: {
    title: 'Adicionar documentos ao caso',
    detail: 'Envie contratos, procurações ou processos para a Justisia ler.',
    action: 'Enviar documentos',
    shortHint: 'Envie os documentos deste caso para a Justisia analisar.',
  },
  agent_draft: {
    title: 'Pedir à Justisia para redigir um documento',
    detail: 'Peça uma petição, parecer ou minuta no padrão do seu escritório.',
    action: 'Pedir à Justisia',
    shortHint: 'Com os documentos prontos, peça à Justisia para redigir uma peça ou minuta.',
  },
  verify_sources: {
    title: 'Conferir o documento e suas fontes',
    detail: 'Abra o documento gerado e verifique citações e trechos destacados na aba Revisão.',
    action: 'Conferir fontes',
    shortHint: 'Revise o documento gerado e confirme as citações e fontes.',
  },
  export_branded: {
    title: 'Exportar no modelo do escritório',
    detail: 'Baixe o resultado em Word (.docx) ou PDF com a identidade do escritório.',
    action: 'Exportar documento',
    shortHint: 'Exporte o documento revisado em PDF ou Word com o padrão do escritório.',
  },
};

export function checklistHref(
  id: ChecklistStepId,
  targets: { caseHref: string | null; artifactId: string | null },
) {
  switch (id) {
    case 'case_open':
      return '/app/vault?tab=casos';
    case 'case_docs':
      return targets.caseHref ?? '/app/vault?tab=casos';
    case 'agent_draft':
      return targets.caseHref ?? '/app/vault?tab=casos';
    case 'verify_sources':
      return targets.artifactId ? `/app/documents/${encodeURIComponent(targets.artifactId)}?tab=review` : (targets.caseHref ?? '/app/vault');
    case 'export_branded':
      return targets.artifactId ? `/app/documents/${encodeURIComponent(targets.artifactId)}` : (targets.caseHref ?? '/app/vault');
  }
}

/** The tour's saved place: a step id, or that the person left the welcome or finished. */
export const tourStepValue = z.enum([...tutorialStepIds, 'dismissed', 'completed']);

/** Storage key used to snooze the onboarding reminder pop-up for the current login session only. */
export function onboardingPromptSnoozeKey(userId: string, officeId: string) {
  return `lume:onboarding-prompt-snooze:${userId}:${officeId}`;
}

export const onboardingUpdate = z.union([
  z.object({ tour: tourStepValue }).strict(),
  z.object({ wizardStep: z.enum(wizardSteps) }).strict(),
  z.object({ wizardComplete: z.literal(true) }).strict(),
  z.object({ wizardSkip: z.literal(true) }).strict(),
  z.object({ wizardPromptIgnore: z.literal(true) }).strict(),
  z.object({ skip: z.enum(checklistStepIds) }).strict(),
  z.object({ dismiss: z.literal(true) }).strict(),
]);
export type OnboardingUpdate = z.infer<typeof onboardingUpdate>;
