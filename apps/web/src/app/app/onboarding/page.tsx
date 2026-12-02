import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SIGN_IN_PATH } from '@/lib/access-paths';
import { getSession, requireWorkspace } from '@/lib/session';
import { database } from '@/lib/database';
import { hasAcceptedAny, hasAcceptedCurrent } from '@/lib/legal-acceptance';
import { LEGAL_UPDATED_LABEL, LEGAL_VERSION } from '@/lib/legal-version';
import { TermsGate } from '@/components/legal-gate';
import { PlanGate } from '@/components/plan-gate';
import { planAccess, planOpen } from '@/lib/billing/plan-access';
import { billingOverview, billingSettings, syncPendingCheckouts } from '@/lib/billing/office-billing';
import { getOfficeProfile } from '@/lib/office-profile';
import { ownProfile } from '@/lib/profile';
import { documentTemplates } from '@/lib/agent-profile';
import { savedWizardStep } from '@/lib/onboarding-state';
import { googleOAuthConfig } from '@/lib/google/config';
import { OnboardingWizard } from '@/components/onboarding/onboarding-wizard';

export const metadata: Metadata = { title: 'Configuração inicial · Justisia' };

export default async function OnboardingPage() {
  const session = await getSession();
  if (!session) redirect(SIGN_IN_PATH);
  const userId = session.user.id;
  const [workspace, accepted, anyAccepted] = await Promise.all([
    requireWorkspace(),
    hasAcceptedCurrent(database, userId, 'terms'),
    hasAcceptedAny(database, userId, 'terms'),
  ]);
  if (!accepted) {
    return <TermsGate version={LEGAL_VERSION} updatedLabel={LEGAL_UPDATED_LABEL} firstTime={!anyAccepted} />;
  }

  const { office, user } = workspace;
  let access = await planAccess(office.officeId, user.id);
  if (!planOpen(access)) {
    const settings = billingSettings();
    if (settings.configured) {
      await syncPendingCheckouts(office.officeId).catch(() => undefined);
      access = await planAccess(office.officeId, user.id);
    }
    if (!planOpen(access)) {
      const overview = await billingOverview(office.officeId);
      const open = overview.checkouts.find(row => row.status === 'PENDING' && (row.kind === 'ONE_TIME' || row.kind === 'SUBSCRIPTION'));
      return (
        <PlanGate
          plan={access}
          price={overview.price}
          configured={settings.configured}
          subscriptions={Boolean(settings.webhookToken)}
          pendingUrl={open?.url ?? null}
        />
      );
    }
  }

  const owner = { officeId: office.officeId, userId: user.id };
  const [officeProfile, userProfile, templates, initialStep, gmailRow] = await Promise.all([
    getOfficeProfile(office.officeId),
    ownProfile(user.id),
    documentTemplates(owner),
    savedWizardStep(owner),
    database.prepare(
      "SELECT 1 AS connected FROM google_connection WHERE office_id = ? AND user_id = ? AND status = 'active' LIMIT 1",
    ).get<{ connected: number }>(office.officeId, user.id).catch(() => undefined),
  ]);

  return (
    <OnboardingWizard
      userId={user.id}
      officeId={office.officeId}
      sessionId={workspace.session.id ?? null}
      initialStep={initialStep}
      userName={user.name}
      initialProfile={userProfile}
      initialOffice={officeProfile}
      initialTemplate={templates.personal ?? templates.office}
      trialEndsAt={access.state === 'trial' && !access.exempt ? access.trialEndsAt : null}
      googleConfigured={Boolean(googleOAuthConfig())}
      gmailConnected={Boolean(gmailRow)}
    />
  );
}
