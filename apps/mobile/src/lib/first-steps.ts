import { apiJson } from './api';

/** The web's first steps on Início, in order; a step is done when its record exists in the office. */
export type ChecklistStepId = 'client' | 'case' | 'lume' | 'task';
/** `processing`: the case has documents, none ready yet for the Lume to read. */
export type ChecklistStepState = 'pending' | 'processing' | 'done' | 'skipped';
export type ChecklistStep = { id: ChecklistStepId; state: ChecklistStepState };
/** `caseId`: the case the Lume step opens, the latest one with a document. */
export type OnboardingChecklist = { steps: ChecklistStep[]; caseId: string | null };
/** As `/api/onboarding` answers: `checklist` is null once the person dismissed it or every step is done or skipped. */
export type OnboardingState = { tourStep: string | null; checklist: OnboardingChecklist | null };
/** What "Pular" and "Dispensar" send, as the web's `onboardingUpdate`. */
export type OnboardingUpdate = { skip: ChecklistStepId } | { dismiss: true };

/** The web's `checklistCopy`, with the app's name for the assistant. */
export const CHECKLIST_COPY: Record<ChecklistStepId, { title: string; detail: string; action: string }> = {
  client: { title: 'Cadastre seu primeiro cliente', detail: 'Nome e contato bastam para começar.', action: 'Novo cliente' },
  case: { title: 'Crie um caso e envie um documento', detail: 'Abra um caso no Cofre e envie um arquivo.', action: 'Abrir o Cofre' },
  lume: { title: 'Peça ao Lume algo sobre o caso', detail: 'Com o caso aberto, peça um resumo ao Lume.', action: 'Abrir o caso' },
  task: { title: 'Crie uma tarefa com prazo', detail: 'Ela aparece na Agenda no dia do prazo.', action: 'Nova tarefa' },
};

export const loadOnboarding = () => apiJson<OnboardingState>('/api/onboarding');

export const updateOnboarding = (change: OnboardingUpdate) =>
  apiJson<OnboardingState>('/api/onboarding', { method: 'PATCH', body: JSON.stringify(change) });
