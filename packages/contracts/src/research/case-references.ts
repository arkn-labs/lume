import { z } from 'zod';
import { decisionAnswer, decisionMode } from './decision';

const uuid = z.uuid();

/** What a judgment is for in a case. */
export const researchReferencePurpose = z.enum(['foundation', 'counterpoint', 'context']);
export type ResearchReferencePurpose = z.infer<typeof researchReferencePurpose>;
export const researchReferencePurposeLabels: Record<ResearchReferencePurpose, string> = { foundation: 'Fundamentação', counterpoint: 'Contraponto', context: 'Contexto' };

/** A comparison of the case's profile with one version of a judgment's material. */
export const researchCaseAssessment = z.object({
  id: uuid, caseId: uuid, materialVersionId: uuid, profileVersion: z.number().nullable(),
  status: z.enum(['queued', 'running', 'evaluated', 'incomplete', 'disabled', 'unavailable', 'budget_exceeded', 'stale']),
  current: z.boolean(), mode: decisionMode, model: z.string().nullable(), reason: z.string().nullable(),
  result: z.object({
    answers: z.record(z.string(), decisionAnswer), composite: z.number().nullable(), compositionVersion: z.string(),
    coverage: z.object({ caseChunksUsed: z.number(), materialChunksUsed: z.number(), materialChunksAvailable: z.number(), partial: z.boolean() }),
    excerpts: z.array(z.object({ source: z.enum(['vault', 'research']), id: z.string(), reference: z.string(), excerpt: z.string() })),
  }).nullable(), createdAt: z.string(), updatedAt: z.string(),
});
export type ResearchCaseAssessmentView = z.infer<typeof researchCaseAssessment>;

/** The web's words for each state of a comparison. */
export const researchAssessmentStatusCopy: Record<ResearchCaseAssessmentView['status'], string> = {
  queued: 'Avaliação aguardando processamento.', running: 'Avaliação em curso.', evaluated: 'Avaliação concluída.',
  incomplete: 'Comparação incompleta: faltam fatos ou trechos suficientes.',
  disabled: 'A avaliação está desligada para este escritório.', unavailable: 'A avaliação está indisponível no momento.',
  budget_exceeded: 'O orçamento de avaliações foi atingido.', stale: 'Esta avaliação está desatualizada. Avalie novamente.',
};

/** A comparison that ended without a verdict lets the person link the judgment anyway ("sem avaliação"). */
export const assessmentAllowsBypass = (assessment: ResearchCaseAssessmentView) =>
  assessment.current && !['queued', 'running', 'stale', 'evaluated'].includes(assessment.status);

/** A judgment's material, pinned to a case as one of its references. */
export const researchCaseReference = z.object({
  id: uuid, caseId: uuid, materialVersionId: uuid, purpose: researchReferencePurpose, notes: z.string(), notesState: z.enum(['visible', 'withheld']), readToken: uuid.nullable(), assessmentId: uuid.nullable(),
  assessment: researchCaseAssessment.nullable(), bypassEvaluation: z.boolean(), version: z.number(), createdAt: z.string(), updatedAt: z.string(),
  material: z.object({
    kind: z.enum(['ementa', 'full_text']),
    materialStatus: z.enum(['pending', 'fetching', 'processing', 'ready', 'unavailable', 'failed', 'restricted']),
    judgmentStatus: z.enum(['candidate', 'active', 'unavailable', 'restricted']),
    title: z.string(), tribunal: z.string(), courtUnit: z.string().nullable(), caseNumber: z.string().nullable(),
    decisionDate: z.string().nullable(), sourceUrl: z.string().nullable(), judgmentId: uuid, materialId: uuid,
    currentVersionId: uuid.nullable(), localAllowed: z.boolean(),
  }).nullable(),
});
export type ResearchCaseReferenceView = z.infer<typeof researchCaseReference>;

/** The reference's evaluation in a line, as the web's case references say it. */
export function referenceAssessmentLine(reference: ResearchCaseReferenceView) {
  const state = reference.assessment?.current
    ? reference.assessment.status === 'evaluated' ? 'Avaliação atual' : 'Avaliação incompleta ou indisponível'
    : reference.assessment ? 'Avaliação desatualizada' : 'Sem avaliação';
  return `${state}${reference.bypassEvaluation ? ' · Adicionada sem avaliação' : ''}`;
}

/** The nearest criterion of each 0–4 score of a comparison, as the web shows it. */
export const assessmentScoreLabels = {
  legal: ['Sem relação', 'Tema amplo', 'Questão parcialmente relacionada', 'Mesma questão com diferenças', 'Mesma questão diretamente examinada'],
  factual: ['Fatos incompatíveis', 'Só características genéricas', 'Algumas circunstâncias comuns', 'Fatos decisivos em grande parte comuns', 'Fatos decisivos comparáveis'],
  procedural: ['Objeto incompatível', 'Relação remota', 'Aplicação condicionada', 'Contexto bastante próximo', 'Pedido e questão comparáveis'],
} as const;
export const assessmentStanceLabels: Record<string, string> = { supports: 'Apoia a tese', opposes: 'Contraria a tese', mixed: 'Relação mista', unrelated: 'Não enfrenta a tese', insufficient: 'Informação insuficiente' };
export const assessmentAdequacyLabels: Record<string, string> = { adequate: 'Adequada', partial: 'Parcial', insufficient: 'Insuficiente' };
export const assessmentConfidenceText = (value: number) => `Confiança do modelo ${Math.round(value * 100)}%${value < 0.6 ? ' · baixa' : ''}`;
