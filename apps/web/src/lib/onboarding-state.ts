import 'server-only';
import { database } from '@/lib/database';
import { checklistStepIds, type ChecklistStep, type ChecklistStepId, type OnboardingState, type OnboardingUpdate } from '@/lib/onboarding-checklist';

type Owner = { userId: string; officeId: string };
type Row = { tourStep: string | null; skipped: string; dismissed: boolean };

async function stateRow({ userId, officeId }: Owner) {
  return database.prepare(`SELECT tour_step AS "tourStep", checklist_skipped AS skipped, checklist_dismissed_at IS NOT NULL AS dismissed
    FROM onboarding_state WHERE user_id=? AND office_id=?`).get<Row>(userId, officeId);
}

function skippedOf(row: Row | undefined): ChecklistStepId[] {
  try {
    const value: unknown = JSON.parse(row?.skipped ?? '[]');
    return Array.isArray(value) ? checklistStepIds.filter(id => value.includes(id)) : [];
  } catch { return []; }
}

/** The tour's saved place, read by the office layout so the welcome never opens after a choice. */
export async function tourStep(owner: Owner) {
  return (await stateRow(owner))?.tourStep ?? null;
}

/**
 * The tour's place and the checklist, each step read from the office's own records. The Lume step
 * counts the person's requests sent with a case or a document in context; a request about a shared
 * case is recorded under the case's office, so it is matched by the person rather than the office.
 */
export async function onboardingState(owner: Owner): Promise<OnboardingState> {
  const row = await stateRow(owner);
  const tour = row?.tourStep ?? null;
  if (row?.dismissed) return { tourStep: tour, checklist: null };
  const facts = await database.prepare(`SELECT
      EXISTS (SELECT 1 FROM crm_client WHERE office_id=?) AS client,
      EXISTS (SELECT 1 FROM vault_document WHERE office_id=? AND scope='case' AND deleted_at IS NULL) AS document,
      EXISTS (SELECT 1 FROM vault_document WHERE office_id=? AND scope='case' AND deleted_at IS NULL AND status='ready') AS ready,
      (SELECT d.case_id FROM vault_document d JOIN vault_case c ON c.id=d.case_id AND c.office_id=d.office_id
        WHERE d.office_id=? AND d.scope='case' AND d.deleted_at IS NULL AND c.deleted_at IS NULL
        ORDER BY (d.status='ready') DESC, d.created_at DESC LIMIT 1) AS "caseId",
      EXISTS (SELECT 1 FROM content_submission WHERE user_id=? AND (scope->>'caseId' IS NOT NULL
        OR jsonb_array_length(COALESCE(scope->'documentIds','[]'::jsonb))>0)) AS lume,
      EXISTS (SELECT 1 FROM agenda_activity WHERE office_id=? AND kind='task' AND due_on IS NOT NULL) AS task`)
    .get<{ client: boolean; document: boolean; ready: boolean; caseId: string | null; lume: boolean; task: boolean }>(
      owner.officeId, owner.officeId, owner.officeId, owner.officeId, owner.userId, owner.officeId);
  const skipped = skippedOf(row);
  const done: Record<ChecklistStepId, boolean> = { client: !!facts?.client, case: !!facts?.document, lume: !!facts?.lume, task: !!facts?.task };
  const steps: ChecklistStep[] = checklistStepIds.map(id => ({
    id,
    state: done[id] ? 'done' : skipped.includes(id) ? 'skipped' : id === 'lume' && facts?.document && !facts.ready ? 'processing' : 'pending',
  }));
  if (steps.every(step => step.state === 'done' || step.state === 'skipped')) return { tourStep: tour, checklist: null };
  return { tourStep: tour, checklist: { steps, caseId: facts?.caseId ?? null } };
}

/** Saves the tour's place, skips a step or dismisses the checklist for good. */
export async function updateOnboarding(owner: Owner, update: OnboardingUpdate) {
  const insert = `INSERT INTO onboarding_state(user_id,office_id,tour_step,checklist_skipped,checklist_dismissed_at) VALUES(?,?,?,?,?)
    ON CONFLICT(user_id,office_id) DO UPDATE SET`;
  if ('tour' in update) {
    await database.prepare(`${insert} tour_step=excluded.tour_step,updated_at=CURRENT_TIMESTAMP`)
      .run(owner.userId, owner.officeId, update.tour, '[]', null);
  } else if ('skip' in update) {
    // Merged in the statement, so two steps skipped at once both stay skipped.
    await database.prepare(`${insert} checklist_skipped=(SELECT COALESCE(jsonb_agg(DISTINCT step),'[]'::jsonb)::text
      FROM jsonb_array_elements_text(onboarding_state.checklist_skipped::jsonb || excluded.checklist_skipped::jsonb) AS step),updated_at=CURRENT_TIMESTAMP`)
      .run(owner.userId, owner.officeId, null, JSON.stringify([update.skip]), null);
  } else {
    await database.prepare(`${insert} checklist_dismissed_at=COALESCE(onboarding_state.checklist_dismissed_at,excluded.checklist_dismissed_at),updated_at=CURRENT_TIMESTAMP`)
      .run(owner.userId, owner.officeId, null, '[]', new Date().toISOString());
  }
  return onboardingState(owner);
}
