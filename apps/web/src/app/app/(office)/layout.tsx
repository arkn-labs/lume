import { SIGN_IN_PATH } from "@/lib/access-paths";
import { LumeWorkspace } from '@/components/lume/lume-workspace';
import { WebMCPProvider } from "@/components/webmcp-provider";
import { getSession, requireWorkspace } from "@/lib/session";
import { redirect } from "next/navigation";
import { database } from "@/lib/database";
import { InvitationNotice } from '@/components/invitation-notice';
import { isWhatsAppEnabled } from '@/lib/whatsapp/rollout';
import { isAdsEnabled } from '@/lib/ads/rollout';
import { avatarUrl } from '@/lib/profile-contract';
import { OnboardingPromptPopup } from '@/components/onboarding/onboarding-prompt-popup';
import { DocumentDraftsProvider } from '@/components/document/document-drafts-provider';
import { TermsGate } from '@/components/legal-gate';
import { LEGAL_UPDATED_LABEL, LEGAL_VERSION } from '@/lib/legal-version';
import { planTaskModel } from '@/lib/ai-connections';
import { planReadsImages } from '@/lib/ai-assignments-core';
import { voiceNoteAvailable } from '@/lib/audio-transcription';
import { WorkspaceQueryProvider } from '@/lib/query/workspace-query-provider';
import { ModuleAccessProvider } from '@/components/module-access';
import { PlanGate } from '@/components/plan-gate';
import { planAccess, planOpen, type PlanAccess } from '@/lib/billing/plan-access';
import { PLAN_NAME } from '@/lib/billing/plan-copy';
import { billingOverview, billingSettings, syncPendingCheckouts } from '@/lib/billing/office-billing';
import { loadOfficeLayoutBootstrap } from '@/lib/workspace-guard';
import { measurePerfPhase } from '@/lib/observability/perf';

/**
 * With the plan closed, the app gives way to the plan screen. Payments still open are read back from
 * Asaas first, so coming back from a paid checkout opens the app without waiting for the webhook.
 */
async function planGate(officeId: string, userId: string, initialAccess: PlanAccess) {
  let access = initialAccess;
  if (planOpen(access)) return { access, gate: null };
  const settings = billingSettings();
  if (settings.configured) {
    await syncPendingCheckouts(officeId).catch(() => undefined);
    access = await planAccess(officeId, userId);
    if (planOpen(access)) return { access, gate: null };
  }
  const overview = await billingOverview(officeId);
  const open = overview.checkouts.find(row => row.status === 'PENDING' && (row.kind === 'ONE_TIME' || row.kind === 'SUBSCRIPTION'));
  return { access, gate: <PlanGate plan={access} price={overview.price} configured={settings.configured} subscriptions={Boolean(settings.webhookToken)} pendingUrl={open?.url ?? null} /> };
}

export default async function OfficeLayout({ children }: { children: React.ReactNode }) {
  return measurePerfPhase('layout', async () => {
    const session = await getSession();
    if (!session) redirect(SIGN_IN_PATH);
    const userId = session.user.id;
    const [initialBootstrap, chatPlan, transcriptionPlan] = await Promise.all([
      loadOfficeLayoutBootstrap(database, userId),
      planTaskModel('agent.chat').catch(() => null),
      planTaskModel('transcription.voice_note').catch(() => null),
    ]);
    let bootstrap = initialBootstrap;
    if (!bootstrap) {
      // First-time office provisioning or portal-only client redirect.
      await requireWorkspace();
      bootstrap = await loadOfficeLayoutBootstrap(database, userId);
      if (!bootstrap) redirect(SIGN_IN_PATH);
    }
    if (!bootstrap.termsAccepted) {
      return <TermsGate version={LEGAL_VERSION} updatedLabel={LEGAL_UPDATED_LABEL} firstTime={!bootstrap.anyTermsAccepted} />;
    }
    const { office } = bootstrap;
    const { user } = session;
    const { gate, access } = await planGate(office.officeId, user.id, bootstrap.plan);
    if (gate) return gate;
    if (bootstrap.needsOnboardingWizard) {
      redirect('/app/onboarding');
    }
    const [whatsappEnabled, adsEnabled, voiceNote] = await Promise.all([
      isWhatsAppEnabled(office.officeId),
      isAdsEnabled({ officeId: office.officeId, userId: user.id }),
      voiceNoteAvailable(transcriptionPlan),
    ]);
    return (
      <WorkspaceQueryProvider key={`${user.id}:${office.officeId}`}>
      <ModuleAccessProvider locked={bootstrap.lockedModules}>
      <DocumentDraftsProvider key={`${user.id}:${office.officeId}`}>
      <LumeWorkspace key={`${user.id}:${office.officeId}`} identity={{ userId: user.id, officeId: office.officeId }}
        aiNoticeAccepted={bootstrap.aiNoticeAccepted} modalities={{ image: chatPlan ? planReadsImages(chatPlan) : false, audio: voiceNote }}
        officeName={office.officeName} platformAdmin={bootstrap.isPlatformAdmin} whatsappEnabled={whatsappEnabled} adsEnabled={adsEnabled}
        person={{ name: user.name, email: user.email, avatarUrl: avatarUrl(user.id, bootstrap.avatarVersion), plan: access.state === 'trial' && !access.exempt ? 'Teste grátis' : PLAN_NAME }}>
          <InvitationNotice count={bootstrap.invitationCount} />
          <OnboardingPromptPopup
            key={`${user.id}:${office.officeId}:${session.session?.id ?? ''}`}
            userId={user.id}
            officeId={office.officeId}
            sessionId={session.session?.id ?? null}
            officeName={office.officeName}
            shouldShow={bootstrap.shouldShowOnboardingPrompt}
          />
          <WebMCPProvider whatsappEnabled={whatsappEnabled}>
            {children}
          </WebMCPProvider>
      </LumeWorkspace>
      </DocumentDraftsProvider>
      </ModuleAccessProvider>
      </WorkspaceQueryProvider>
    );
  });
}
