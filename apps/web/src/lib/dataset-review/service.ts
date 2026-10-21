import 'server-only';
import type { WorkspaceContext } from '@/lib/application/context';
import { CapabilityError } from '@/lib/capabilities/errors';
import { database } from '@/lib/database';
import { findOfficeForUser } from '@/lib/offices';
import {
  exampleSchema, saveReviewSchema,
  type DatasetExample, type SavedReview,
} from './contracts';
import examplesData from './examples.json';

export const datasetExamples: DatasetExample[] = exampleSchema.array().parse(examplesData);
const exampleById = new Map(datasetExamples.map(item => [item.id, item]));

type ReviewRow = {
  example_id: string; verdict: SavedReview['verdict'];
  score_legal: number; score_fidelity: number; score_structure: number;
  score_writing: number; score_usefulness: number;
  issue_tags: unknown; think_rating: SavedReview['thinkRating'];
  confidence: SavedReview['confidence'];
  corrected_assistant: string; comments: string;
  version: number; updated_at: string;
};

function toReview(row: ReviewRow): SavedReview {
  return {
    exampleId: row.example_id,
    verdict: row.verdict,
    scores: {
      legal: row.score_legal, fidelity: row.score_fidelity, structure: row.score_structure,
      writing: row.score_writing, usefulness: row.score_usefulness,
    },
    issueTags: Array.isArray(row.issue_tags) ? row.issue_tags as SavedReview['issueTags'] : [],
    thinkRating: row.think_rating,
    confidence: row.confidence,
    correctedAssistant: row.corrected_assistant,
    comments: row.comments,
    version: row.version,
    updatedAt: row.updated_at,
  };
}

async function reviewer(context: WorkspaceContext) {
  const member = await database
    .prepare('SELECT 1 FROM office_member WHERE office_id=? AND user_id=?')
    .get(context.officeId, context.userId);
  if (!member) throw new CapabilityError('FORBIDDEN', 'Seu acesso ao escritório foi removido.');
  const user = await database.prepare('SELECT name,email FROM "user" WHERE id=?')
    .get<{ name: string; email: string }>(context.userId);
  if (!user) throw new CapabilityError('FORBIDDEN', 'Sua conta não foi encontrada.');
  const office = await findOfficeForUser(database, context.userId);
  return { name: user.name, email: user.email, officeName: office?.officeName ?? '' };
}

export async function listDatasetReview(context: WorkspaceContext) {
  const who = await reviewer(context);
  const rows = await database.prepare(
    'SELECT * FROM dataset_review WHERE office_id=? AND user_id=? ORDER BY updated_at DESC',
  ).all<ReviewRow>(context.officeId, context.userId);
  return { reviewer: who, examples: datasetExamples, reviews: rows.map(toReview) };
}

export async function saveDatasetReview(context: WorkspaceContext, raw: unknown) {
  const input = saveReviewSchema.parse(raw);
  const example = exampleById.get(input.exampleId);
  if (!example) throw new CapabilityError('NOT_FOUND', 'Exemplo não encontrado.');
  const who = await reviewer(context);
  const row = await database.prepare(`
    INSERT INTO dataset_review(
      office_id,user_id,reviewer_name,reviewer_email,example_id,task,verdict,
      score_legal,score_fidelity,score_structure,score_writing,score_usefulness,
      issue_tags,think_rating,confidence,corrected_assistant,comments)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?::jsonb,?,?,?,?)
    ON CONFLICT (office_id,user_id,example_id) DO UPDATE SET
      reviewer_name=EXCLUDED.reviewer_name, reviewer_email=EXCLUDED.reviewer_email,
      task=EXCLUDED.task, verdict=EXCLUDED.verdict,
      score_legal=EXCLUDED.score_legal, score_fidelity=EXCLUDED.score_fidelity,
      score_structure=EXCLUDED.score_structure, score_writing=EXCLUDED.score_writing,
      score_usefulness=EXCLUDED.score_usefulness, issue_tags=EXCLUDED.issue_tags,
      think_rating=EXCLUDED.think_rating, confidence=EXCLUDED.confidence,
      corrected_assistant=EXCLUDED.corrected_assistant, comments=EXCLUDED.comments,
      version=dataset_review.version+1, updated_at=CURRENT_TIMESTAMP
    RETURNING *`).get<ReviewRow>(
    context.officeId, context.userId, who.name, who.email, example.id, example.task, input.verdict,
    input.scores.legal, input.scores.fidelity, input.scores.structure,
    input.scores.writing, input.scores.usefulness,
    JSON.stringify(input.issueTags), input.thinkRating, input.confidence,
    input.correctedAssistant, input.comments,
  );
  if (!row) throw new CapabilityError('CONFLICT', 'Não foi possível salvar. Tente novamente.');
  return { saved: true as const, review: toReview(row) };
}

/** Dataset corrigido do proprio revisor: so aprovados, com a saida corrigida. */
export async function exportDatasetReview(context: WorkspaceContext) {
  const who = await reviewer(context);
  const rows = await database.prepare(
    `SELECT * FROM dataset_review WHERE office_id=? AND user_id=?
     AND verdict IN ('approved','approved_with_corrections') ORDER BY example_id`,
  ).all<ReviewRow>(context.officeId, context.userId);
  const examples = [];
  for (const row of rows) {
    const example = exampleById.get(row.example_id);
    if (!example) continue;
    const corrected = row.corrected_assistant.trim() ? row.corrected_assistant : example.assistant;
    examples.push({
      id: example.id, task: example.task, area: example.area, tipo_peca: example.tipoPeca,
      messages: [
        { role: 'system', content: example.system },
        { role: 'user', content: example.user },
        { role: 'assistant', content: corrected },
      ],
      review: {
        verdict: row.verdict, reviewer_name: who.name, reviewer_email: who.email,
        updated_at: row.updated_at,
      },
    });
  }
  return {
    schemaVersion: 'lume.dataset-review.v1',
    purpose: 'fine_tuning_sft',
    locale: 'pt-BR',
    exportedAt: new Date().toISOString(),
    reviewer: who,
    examples,
  };
}
