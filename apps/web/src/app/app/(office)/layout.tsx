import { SIGN_IN_PATH } from "@/lib/access-paths";
import { cache } from "react";
import { LumeWorkspace } from '@/components/lume/lume-workspace';
import { WebMCPProvider } from "@/components/webmcp-provider";
import { getSession, requireWorkspace } from "@/lib/session";
import { redirect } from "next/navigation";
import { database } from "@/lib/database";
import { isPlatformAdmin } from "@/lib/platform-core";
import { InvitationNotice } from '@/components/invitation-notice';
import { isWhatsAppEnabled } from '@/lib/whatsapp/rollout';
import { isAdsEnabled } from '@/lib/ads/rollout';
import { avatarUrl } from '@/lib/profile-contract';
import { OnboardingPromptPopup } from '@/components/onboarding/onboarding-prompt-popup';
import { needsOnboardingWizard, shouldShowOnboardingPrompt } from '@/lib/onboarding-state';
import { DocumentDraftsProvider } from '@/components/document/document-drafts-provider';
import { TermsGate } from '@/components/legal-gate';
import { hasAcceptedAny, hasAcceptedCurrent } from '@/lib/legal-acceptance';
import { LEGAL_UPDATED_LABEL, LEGAL_VERSION } from '@/lib/legal-version';
import { planTaskModel } from '@/lib/ai-connections';
import { planReadsImages } from '@/lib/ai-assignments-core';
import { voiceNoteAvailable } from '@/lib/audio-transcription';
import { WorkspaceQueryProvider } from '@/lib/query/workspace-query-provider';
import { lockedModules } from '@/lib/billing/modules';
import { ModuleAccessProvider } from '@/components/module-access';
import { PlanGate } from '@/components/plan-gate';
import { planAccess, planOpen } from '@/lib/billing/plan-access';
import { billingOverview, billingSettings, syncPendingCheckouts } from '@/lib/billing/office-billing';

const platformAdminFor = cache((userId: string) => isPlatformAdmin(database, userId));

/**
 * With the plan closed, the app gives way to the plan screen. Payments still open are read back from
 * Asaas first, so coming back from a paid checkout opens the app without waiting for the webhook.
 */
async function planGate(officeId: string, userId: string) {
  let access = await planAccess(officeId, userId);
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
  const session = await getSession();
  if (!session) redirect(SIGN_IN_PATH);
  const userId = session.user.id;
  const [workspace, accepted, anyAccepted] = await Promise.all([
    requireWorkspace(),
    hasAcceptedCurrent(database, userId, 'terms'),
    hasAcceptedAny(database, userId, 'terms'),
  ]);
  if (!accepted)
    return <TermsGate version={LEGAL_VERSION} updatedLabel={LEGAL_UPDATED_LABEL} firstTime={!anyAccepted} />;
  const { office, user } = workspace;
  const { gate } = await planGate(office.officeId, user.id);
  if (gate) return gate;
  if (await needsOnboardingWizard({ userId: user.id, officeId: office.officeId })) {
    redirect('/app/onboarding');
  }
  const [whatsappEnabled, adsEnabled, invitationRow, photo, platformAdmin, aiNoticeAccepted, chatPlan, transcriptionPlan, locked, showOnboardingPrompt] = await Promise.all([
    isWhatsAppEnabled(office.officeId),
    isAdsEnabled({ officeId: office.officeId, userId: user.id }),
    database.prepare(`SELECT count(*) AS n FROM collaboration_invitation
      WHERE recipient_user_id=? AND status='pending' AND expires_at>CURRENT_TIMESTAMP`).get(userId),
    database.prepare('SELECT avatar_version AS "avatarVersion" FROM user_profile WHERE user_id=?').get<{ avatarVersion: string | null }>(userId),
    platformAdminFor(userId),
    hasAcceptedCurrent(database, user.id, 'ai_notice'),
    planTaskModel('agent.chat').catch(() => null),
    planTaskModel('transcription.voice_note').catch(() => null),
    lockedModules(office.officeId),
    shouldShowOnboardingPrompt({ userId: user.id, officeId: office.officeId }),
  ]);
  const voiceNote = await voiceNoteAvailable(transcriptionPlan);
  const invitationCount = Number(invitationRow?.n ?? 0);
  return (
    <WorkspaceQueryProvider key={`${user.id}:${office.officeId}`}>
    <ModuleAccessProvider locked={locked}>
    <DocumentDraftsProvider key={`${user.id}:${office.officeId}`}>
    <LumeWorkspace key={`${user.id}:${office.officeId}`} identity={{ userId: user.id, officeId: office.officeId }}
      aiNoticeAccepted={aiNoticeAccepted} modalities={{ image: chatPlan ? planReadsImages(chatPlan) : false, audio: voiceNote }}
      officeName={office.officeName} platformAdmin={platformAdmin} whatsappEnabled={whatsappEnabled} adsEnabled={adsEnabled}
      person={{ name: user.name, email: user.email, avatarUrl: avatarUrl(user.id, photo?.avatarVersion ?? null) }}>
        <InvitationNotice count={invitationCount} />
        <OnboardingPromptPopup
          key={`${user.id}:${office.officeId}:${workspace.session.id ?? ''}`}
          userId={user.id}
          officeId={office.officeId}
          sessionId={workspace.session.id ?? null}
          officeName={office.officeName}
          shouldShow={showOnboardingPrompt}
        />
        <WebMCPProvider whatsappEnabled={whatsappEnabled}>
          {children}
        </WebMCPProvider>
    </LumeWorkspace>
    </DocumentDraftsProvider>
    </ModuleAccessProvider>
    </WorkspaceQueryProvider>
  );
}
