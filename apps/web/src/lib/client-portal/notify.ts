import 'server-only';
import { database } from '@/lib/database';
import { captureOperationalError } from '@/lib/observability/report';
import { personalEmailSettings, sendPersonalEmail } from '@/lib/personal-chat/email-transport';
import { portalInviteEmail, portalNoticeEmail, type PortalNoticeKind } from './emails';
import type { PortalInvitationDelivery } from './contracts';

/** The public origin of the links in the e-mails; the same one the other messages use (docs/mensagens.md). */
const origin = () => (process.env.BETTER_AUTH_URL || 'http://localhost:3000').replace(/\/+$/, '');

type Target = { email: string; officeName: string; clientName: string };
async function target(officeId: string, clientId: string, active: boolean): Promise<Target | undefined> {
  return database.prepare(`SELECT p.email,o.name AS officeName,c.name AS clientName FROM client_portal_access p
    JOIN office o ON o.id=p.office_id JOIN crm_client c ON c.office_id=p.office_id AND c.id=p.client_id
    WHERE p.office_id=? AND p.client_id=? AND p.revoked_at IS NULL AND ${active ? 'p.accepted_at IS NOT NULL' : 'p.accepted_at IS NULL'}`)
    .get<Target>(officeId, clientId);
}

/**
 * Sends the invitation of the client's access and records what the transport answered. The link is
 * also returned to the lawyer, so a missing or failing mail setup never leaves the client out.
 */
export async function deliverInvitation(officeId: string, clientId: string, invitationPath: string): Promise<PortalInvitationDelivery> {
  const access = await target(officeId, clientId, false);
  if (!access) return 'failed';
  let delivery: PortalInvitationDelivery = 'not_configured';
  if (personalEmailSettings()) {
    try {
      const result = await sendPersonalEmail({ to: access.email, ...portalInviteEmail({ officeName: access.officeName, clientName: access.clientName, url: `${origin()}${invitationPath}` }) });
      delivery = result.state === 'accepted' ? 'sent' : 'failed';
      if (result.state !== 'accepted') captureOperationalError(new Error('Portal invitation email was not accepted.'), 'client-portal.invitation-email', { code: result.code });
    } catch (error) { delivery = 'failed'; captureOperationalError(error, 'client-portal.invitation-email'); }
  }
  // Only the invitation that was just made: a newer one (a renewal in between) keeps its own record.
  await database.prepare(`UPDATE client_portal_access SET invite_delivery=?,invite_sent_at=${delivery === 'sent' ? 'CURRENT_TIMESTAMP' : 'NULL'}
    WHERE office_id=? AND client_id=? AND accepted_at IS NULL AND revoked_at IS NULL`).run(delivery, officeId, clientId);
  return delivery;
}

/**
 * A short e-mail to an active client: something is waiting in the portal. Best effort, after the
 * action that caused it. A run of unread messages sends one notice, not one per message.
 */
export async function noticeClient(officeId: string, clientId: string, kind: PortalNoticeKind) {
  try {
    if (!personalEmailSettings()) return;
    const access = await target(officeId, clientId, true);
    if (!access) return;
    if (kind === 'message') {
      const unread = await database.prepare("SELECT count(*)::int AS total FROM portal_message WHERE office_id=? AND client_id=? AND sender_kind='office' AND read_at IS NULL")
        .get<{ total: number }>(officeId, clientId);
      if ((unread?.total ?? 0) > 1) return;
    }
    const result = await sendPersonalEmail({ to: access.email, ...portalNoticeEmail({ kind, officeName: access.officeName, clientName: access.clientName, url: `${origin()}/client` }) });
    if (result.state !== 'accepted') captureOperationalError(new Error('Portal notice email was not accepted.'), 'client-portal.notice-email', { code: result.code, kind });
  } catch (error) { captureOperationalError(error, 'client-portal.notice-email', { kind }); }
}
