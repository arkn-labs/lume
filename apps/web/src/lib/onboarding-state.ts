import 'server-only';
import { database } from '@/lib/database';
import {
  checklistStepIds,
  wizardSteps,
  type ChecklistStep,
  type ChecklistStepId,
  type OnboardingState,
  type OnboardingUpdate,
  type WizardStep,
} from '@/lib/onboarding-checklist';

type Owner = { userId: string; officeId: string };
type Row = {
  tourStep: string | null;
  wizardStep: string | null;
  wizardCompleted: boolean;
  wizardSkipped: boolean;
  wizardPromptIgnored: boolean;
  skipped: string;
  dismissed: boolean;
};

async function stateRow({ userId, officeId }: Owner) {
  return database.prepare(`
    SELECT tour_step AS "tourStep",
      wizard_step AS "wizardStep",
      wizard_completed_at IS NOT NULL AS "wizardCompleted",
      wizard_skipped_at IS NOT NULL AS "wizardSkipped",
      wizard_prompt_ignored_at IS NOT NULL AS "wizardPromptIgnored",
      checklist_skipped AS skipped,
      checklist_dismissed_at IS NOT NULL AS dismissed
    FROM onboarding_state
    WHERE user_id = ? AND office_id = ?
  `).get<Row>(userId, officeId);
}

function skippedOf(row: Row | undefined): ChecklistStepId[] {
  try {
    const value: unknown = JSON.parse(row?.skipped ?? '[]');
    // Unknown legacy step IDs (e.g. client/case/lume/task) are ignored cleanly.
    return Array.isArray(value) ? checklistStepIds.filter(id => value.includes(id)) : [];
  } catch {
    return [];
  }
}

function parseWizardStep(value: string | null | undefined): WizardStep | null {
  return value && (wizardSteps as readonly string[]).includes(value) ? (value as WizardStep) : null;
}

/** The tour's saved place, read by the office layout. */
export async function tourStep(owner: Owner) {
  return (await stateRow(owner))?.tourStep ?? null;
}

/**
 * True only for brand-new accounts that have neither completed nor skipped the full-page wizard
 * (and have no legacy tour progress). Existing accounts are backfilled in migration 0145.
 */
export async function needsOnboardingWizard(owner: Owner): Promise<boolean> {
  const row = await stateRow(owner);
  if (!row) return true;
  if (row.wizardCompleted || row.wizardSkipped || row.tourStep !== null) return false;
  return true;
}

export async function savedWizardStep(owner: Owner): Promise<WizardStep> {
  const row = await stateRow(owner);
  return parseWizardStep(row?.wizardStep) ?? 'welcome';
}

/**
 * True for already-registered accounts (or users who clicked "Pular por enquanto") that have not
 * completed the full-page onboarding wizard and have not explicitly clicked "Ignorar" on the login pop-up.
 */
export async function shouldShowOnboardingPrompt(owner: Owner): Promise<boolean> {
  const row = await stateRow(owner);
  if (!row) return false;
  return !row.wizardCompleted && !row.wizardPromptIgnored;
}

/**
 * Onboarding progress and guided 5-step checklist, each step auto-detected from real database
 * records in the authenticated office/account.
 */
export async function onboardingState(owner: Owner): Promise<OnboardingState> {
  const row = await stateRow(owner);
  const tour = row?.tourStep ?? null;
  const wizardStep = parseWizardStep(row?.wizardStep);
  const wizardDone = Boolean(row?.wizardCompleted || row?.wizardSkipped);
  if (row?.dismissed) return { tourStep: tour, wizardStep, wizardDone, checklist: null };

  const facts = await database.prepare(`
    SELECT
      EXISTS (SELECT 1 FROM vault_case WHERE office_id = ? AND deleted_at IS NULL) AS "caseOpen",
      EXISTS (SELECT 1 FROM vault_document WHERE office_id = ? AND scope = 'case' AND deleted_at IS NULL) AS "caseDocs",
      EXISTS (SELECT 1 FROM vault_document WHERE office_id = ? AND scope = 'case' AND deleted_at IS NULL AND status = 'ready') AS "docsReady",
      COALESCE(
        (SELECT d.case_id FROM vault_document d JOIN vault_case c ON c.id = d.case_id AND c.office_id = d.office_id
          WHERE d.office_id = ? AND d.scope = 'case' AND d.deleted_at IS NULL AND c.deleted_at IS NULL
          ORDER BY (d.status = 'ready') DESC, d.created_at DESC LIMIT 1),
        (SELECT c.id FROM vault_case c WHERE c.office_id = ? AND c.deleted_at IS NULL ORDER BY c.created_at DESC LIMIT 1)
      ) AS "caseId",
      EXISTS (SELECT 1 FROM ai_artifact WHERE office_id = ? AND user_id = ? AND kind IN ('document', 'draft') AND length(trim(content)) > 0) AS "agentDraft",
      (SELECT id FROM ai_artifact WHERE office_id = ? AND user_id = ? AND kind IN ('document', 'draft') AND length(trim(content)) > 0 ORDER BY updated_at DESC LIMIT 1) AS "artifactId",
      (
        EXISTS (SELECT 1 FROM artifact_verification WHERE office_id = ? AND user_id = ? AND status = 'completed')
        OR EXISTS (SELECT 1 FROM artifact_human_review r JOIN ai_artifact a ON a.id = r.artifact_id WHERE a.office_id = ? AND r.user_id = ? AND r.decision IN ('confirmed', 'needs_adjustment'))
        OR EXISTS (SELECT 1 FROM artifact_comment WHERE office_id = ? AND user_id = ?)
      ) AS "verifySources",
      EXISTS (SELECT 1 FROM office_audit_event WHERE office_id = ? AND action = 'artifact.exported') AS "exportBranded"
  `).get<{
    caseOpen: boolean;
    caseDocs: boolean;
    docsReady: boolean;
    caseId: string | null;
    agentDraft: boolean;
    artifactId: string | null;
    verifySources: boolean;
    exportBranded: boolean;
  }>(
    owner.officeId,
    owner.officeId,
    owner.officeId,
    owner.officeId,
    owner.officeId,
    owner.officeId, owner.userId,
    owner.officeId, owner.userId,
    owner.officeId, owner.userId,
    owner.officeId, owner.userId,
    owner.officeId, owner.userId,
    owner.officeId,
  );

  const skipped = skippedOf(row);
  const done: Record<ChecklistStepId, boolean> = {
    case_open: !!facts?.caseOpen,
    case_docs: !!facts?.caseDocs,
    agent_draft: !!facts?.agentDraft,
    verify_sources: !!facts?.verifySources,
    export_branded: !!facts?.exportBranded,
  };

  const steps: ChecklistStep[] = checklistStepIds.map(id => ({
    id,
    state: done[id]
      ? 'done'
      : skipped.includes(id)
        ? 'skipped'
        : id === 'agent_draft' && facts?.caseDocs && !facts.docsReady
          ? 'processing'
          : 'pending',
  }));

  if (steps.every(step => step.state === 'done' || step.state === 'skipped')) {
    return { tourStep: tour, wizardStep, wizardDone, checklist: null };
  }

  return {
    tourStep: tour,
    wizardStep,
    wizardDone,
    checklist: {
      steps,
      caseId: facts?.caseId ?? null,
      artifactId: facts?.artifactId ?? null,
    },
  };
}

/** Saves tour progress, wizard progress/completion/skip, checklist step skip, or global dismissal. */
export async function updateOnboarding(owner: Owner, update: OnboardingUpdate) {
  const baseInsert = `INSERT INTO onboarding_state(user_id, office_id, tour_step, checklist_skipped, checklist_dismissed_at, wizard_step, wizard_completed_at, wizard_skipped_at, checklist_version)
    VALUES(?, ?, ?, ?, ?, ?, ?, ?, 2)
    ON CONFLICT(user_id, office_id) DO UPDATE SET`;

  if ('tour' in update) {
    await database.prepare(`${baseInsert} tour_step = excluded.tour_step, updated_at = CURRENT_TIMESTAMP`)
      .run(owner.userId, owner.officeId, update.tour, '[]', null, null, null, null);
  } else if ('wizardStep' in update) {
    await database.prepare(`${baseInsert} wizard_step = excluded.wizard_step, updated_at = CURRENT_TIMESTAMP`)
      .run(owner.userId, owner.officeId, null, '[]', null, update.wizardStep, null, null);
  } else if ('wizardComplete' in update) {
    const now = new Date().toISOString();
    await database.prepare(`${baseInsert} wizard_step = 'materials', wizard_completed_at = COALESCE(onboarding_state.wizard_completed_at, excluded.wizard_completed_at), checklist_version = 2, updated_at = CURRENT_TIMESTAMP`)
      .run(owner.userId, owner.officeId, null, '[]', null, 'materials', now, null);
  } else if ('wizardSkip' in update) {
    const now = new Date().toISOString();
    await database.prepare(`${baseInsert} wizard_skipped_at = COALESCE(onboarding_state.wizard_skipped_at, excluded.wizard_skipped_at), checklist_version = 2, updated_at = CURRENT_TIMESTAMP`)
      .run(owner.userId, owner.officeId, null, '[]', null, null, null, now);
  } else if ('wizardPromptIgnore' in update) {
    const now = new Date().toISOString();
    await database.prepare(`INSERT INTO onboarding_state(user_id, office_id, tour_step, checklist_skipped, checklist_dismissed_at, wizard_step, wizard_completed_at, wizard_skipped_at, wizard_prompt_ignored_at, checklist_version)
      VALUES(?, ?, NULL, '[]', NULL, NULL, NULL, ?, ?, 2)
      ON CONFLICT(user_id, office_id) DO UPDATE SET
        wizard_skipped_at = COALESCE(onboarding_state.wizard_skipped_at, excluded.wizard_skipped_at),
        wizard_prompt_ignored_at = COALESCE(onboarding_state.wizard_prompt_ignored_at, excluded.wizard_prompt_ignored_at),
        updated_at = CURRENT_TIMESTAMP`)
      .run(owner.userId, owner.officeId, now, now);
  } else if ('skip' in update) {
    await database.prepare(`${baseInsert} checklist_skipped = (SELECT COALESCE(jsonb_agg(DISTINCT step), '[]'::jsonb)::text
      FROM jsonb_array_elements_text(onboarding_state.checklist_skipped::jsonb || excluded.checklist_skipped::jsonb) AS step), updated_at = CURRENT_TIMESTAMP`)
      .run(owner.userId, owner.officeId, null, JSON.stringify([update.skip]), null, null, null, null);
  } else {
    await database.prepare(`${baseInsert} checklist_dismissed_at = COALESCE(onboarding_state.checklist_dismissed_at, excluded.checklist_dismissed_at), updated_at = CURRENT_TIMESTAMP`)
      .run(owner.userId, owner.officeId, null, '[]', new Date().toISOString(), null, null, null);
  }

  return onboardingState(owner);
}
