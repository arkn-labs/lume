import 'server-only';
import type { Database } from './db/types';
import { currentLegalVersion } from './legal-acceptance';
import { TRIAL_DAYS, type PlanAccess, type PlanState } from './billing/plan-access';
import { extraModuleSlugs, type ExtraModule } from './navigation';
import type { OfficeMembership } from './offices';

export type WorkspaceGuardSnapshot = {
  office: OfficeMembership;
  termsAccepted: boolean;
  isPlatformAdmin: boolean;
  plan: PlanAccess;
  moduleOpen: boolean;
};

type GuardRow = {
  officeId: string;
  officeName: string;
  termsAccepted: boolean;
  isPlatformAdmin: boolean;
  paidUntil: string | null;
  trialEndsAt: string;
  planPaid: boolean;
  planTrial: boolean;
  moduleOpen: boolean;
};

/**
 * Loads office membership, legal terms acceptance, platform admin status, plan state, and optional
 * extra-module access in one PostgreSQL roundtrip for already-provisioned office users.
 * Returns null only when the user has no office membership yet (new account or portal-only client).
 */
export async function loadWorkspaceGuard(
  db: Pick<Database, 'prepare'>,
  userId: string,
  extraModule: ExtraModule | null,
): Promise<WorkspaceGuardSnapshot | null> {
  const row = await db.prepare(`
    SELECT
      o.id AS "officeId",
      o.name AS "officeName",
      EXISTS (
        SELECT 1 FROM legal_acceptance la
        WHERE la.user_id = ? AND la.document = 'terms' AND la.version = ?
      ) AS "termsAccepted",
      EXISTS (
        SELECT 1 FROM platform_admin pa
        WHERE pa.user_id = ?
      ) AS "isPlatformAdmin",
      b.paid_until AS "paidUntil",
      COALESCE(b.trial_ends_at, o.created_at + make_interval(days => ?)) AS "trialEndsAt",
      COALESCE(b.paid_until > CURRENT_TIMESTAMP, false) AS "planPaid",
      COALESCE(b.trial_ends_at, o.created_at + make_interval(days => ?)) > CURRENT_TIMESTAMP AS "planTrial",
      CASE WHEN ?::text IS NULL THEN true ELSE (
        EXISTS (
          SELECT 1 FROM office_module_access a
          WHERE a.office_id = o.id
            AND a.module = ?
            AND a.revoked_at IS NULL
            AND a.ends_at > CURRENT_TIMESTAMP
            AND (
              (a.source = 'grant' AND a.starts_at <= CURRENT_TIMESTAMP)
              OR (a.source = 'purchase' AND COALESCE(b.paid_until > CURRENT_TIMESTAMP, false))
            )
        )
      ) END AS "moduleOpen"
    FROM office_member m
    JOIN office o ON o.id = m.office_id
    LEFT JOIN office_billing b ON b.office_id = o.id
    WHERE m.user_id = ?
    LIMIT 1
  `).get<GuardRow>(
    userId,
    currentLegalVersion('terms'),
    userId,
    TRIAL_DAYS,
    TRIAL_DAYS,
    extraModule,
    extraModule,
    userId,
  );
  if (!row) return null;
  const state: PlanState = row.planPaid ? 'paid' : row.planTrial ? 'trial' : 'expired';
  return {
    office: { officeId: row.officeId, officeName: row.officeName },
    termsAccepted: Boolean(row.termsAccepted),
    isPlatformAdmin: Boolean(row.isPlatformAdmin),
    plan: {
      state,
      exempt: Boolean(row.isPlatformAdmin),
      paidUntil: row.paidUntil && new Date(row.paidUntil).toISOString(),
      trialEndsAt: new Date(row.trialEndsAt).toISOString(),
    },
    moduleOpen: Boolean(row.isPlatformAdmin) || Boolean(row.moduleOpen),
  };
}

export type OfficeLayoutBootstrap = {
  office: OfficeMembership;
  termsAccepted: boolean;
  anyTermsAccepted: boolean;
  aiNoticeAccepted: boolean;
  isPlatformAdmin: boolean;
  plan: PlanAccess;
  needsOnboardingWizard: boolean;
  shouldShowOnboardingPrompt: boolean;
  invitationCount: number;
  avatarVersion: string | null;
  lockedModules: ExtraModule[];
};

type LayoutBootstrapRow = {
  officeId: string;
  officeName: string;
  termsAccepted: boolean;
  anyTermsAccepted: boolean;
  aiNoticeAccepted: boolean;
  isPlatformAdmin: boolean;
  paidUntil: string | null;
  trialEndsAt: string;
  planPaid: boolean;
  planTrial: boolean;
  hasOnboardingRow: boolean;
  onboardingTourStep: string | null;
  onboardingWizardCompleted: boolean;
  onboardingWizardSkipped: boolean;
  onboardingPromptIgnored: boolean;
  invitationCount: number;
  avatarVersion: string | null;
  openModules: string[] | null;
};

/**
 * Loads all PostgreSQL state required by `OfficeLayout` in one roundtrip instead of chaining
 * 15+ separate queries across 6 sequential stages. Returns null only when the user has no office
 * membership yet (first-time provisioning or portal-only client account).
 */
export async function loadOfficeLayoutBootstrap(
  db: Pick<Database, 'prepare'>,
  userId: string,
): Promise<OfficeLayoutBootstrap | null> {
  const row = await db.prepare(`
    SELECT
      o.id AS "officeId",
      o.name AS "officeName",
      EXISTS (
        SELECT 1 FROM legal_acceptance la
        WHERE la.user_id = ? AND la.document = 'terms' AND la.version = ?
      ) AS "termsAccepted",
      EXISTS (
        SELECT 1 FROM legal_acceptance la
        WHERE la.user_id = ? AND la.document = 'terms'
      ) AS "anyTermsAccepted",
      EXISTS (
        SELECT 1 FROM legal_acceptance la
        WHERE la.user_id = ? AND la.document = 'ai_notice' AND la.version = ?
      ) AS "aiNoticeAccepted",
      EXISTS (
        SELECT 1 FROM platform_admin pa
        WHERE pa.user_id = ?
      ) AS "isPlatformAdmin",
      b.paid_until AS "paidUntil",
      COALESCE(b.trial_ends_at, o.created_at + make_interval(days => ?)) AS "trialEndsAt",
      COALESCE(b.paid_until > CURRENT_TIMESTAMP, false) AS "planPaid",
      COALESCE(b.trial_ends_at, o.created_at + make_interval(days => ?)) > CURRENT_TIMESTAMP AS "planTrial",
      ob.user_id IS NOT NULL AS "hasOnboardingRow",
      ob.tour_step AS "onboardingTourStep",
      ob.wizard_completed_at IS NOT NULL AS "onboardingWizardCompleted",
      ob.wizard_skipped_at IS NOT NULL AS "onboardingWizardSkipped",
      ob.wizard_prompt_ignored_at IS NOT NULL AS "onboardingPromptIgnored",
      (
        SELECT count(*)::int FROM collaboration_invitation ci
        WHERE ci.recipient_user_id = ? AND ci.status = 'pending' AND ci.expires_at > CURRENT_TIMESTAMP
      ) AS "invitationCount",
      up.avatar_version AS "avatarVersion",
      COALESCE((
        SELECT array_agg(DISTINCT a.module)
        FROM office_module_access a
        WHERE a.office_id = o.id
          AND a.revoked_at IS NULL
          AND a.ends_at > CURRENT_TIMESTAMP
          AND (
            (a.source = 'grant' AND a.starts_at <= CURRENT_TIMESTAMP)
            OR (a.source = 'purchase' AND COALESCE(b.paid_until > CURRENT_TIMESTAMP, false))
          )
      ), ARRAY[]::text[]) AS "openModules"
    FROM office_member m
    JOIN office o ON o.id = m.office_id
    LEFT JOIN office_billing b ON b.office_id = o.id
    LEFT JOIN onboarding_state ob ON ob.user_id = m.user_id AND ob.office_id = o.id
    LEFT JOIN user_profile up ON up.user_id = m.user_id
    WHERE m.user_id = ?
    LIMIT 1
  `).get<LayoutBootstrapRow>(
    userId,
    currentLegalVersion('terms'),
    userId,
    userId,
    currentLegalVersion('ai_notice'),
    userId,
    TRIAL_DAYS,
    TRIAL_DAYS,
    userId,
    userId,
  );
  if (!row) return null;
  const state: PlanState = row.planPaid ? 'paid' : row.planTrial ? 'trial' : 'expired';
  const openSet = new Set(row.openModules ?? []);
  const needsWizard = !row.hasOnboardingRow
    ? true
    : !(row.onboardingWizardCompleted || row.onboardingWizardSkipped || row.onboardingTourStep !== null);
  const showPrompt = row.hasOnboardingRow
    ? (!row.onboardingWizardCompleted && !row.onboardingPromptIgnored)
    : false;
  return {
    office: { officeId: row.officeId, officeName: row.officeName },
    termsAccepted: Boolean(row.termsAccepted),
    anyTermsAccepted: Boolean(row.anyTermsAccepted),
    aiNoticeAccepted: Boolean(row.aiNoticeAccepted),
    isPlatformAdmin: Boolean(row.isPlatformAdmin),
    plan: {
      state,
      exempt: Boolean(row.isPlatformAdmin),
      paidUntil: row.paidUntil && new Date(row.paidUntil).toISOString(),
      trialEndsAt: new Date(row.trialEndsAt).toISOString(),
    },
    needsOnboardingWizard: needsWizard,
    shouldShowOnboardingPrompt: showPrompt,
    invitationCount: Number(row.invitationCount ?? 0),
    avatarVersion: row.avatarVersion ?? null,
    lockedModules: row.isPlatformAdmin ? [] : extraModuleSlugs.filter(slug => !openSet.has(slug)),
  };
}
