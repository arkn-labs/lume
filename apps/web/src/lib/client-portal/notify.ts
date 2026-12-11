import 'server-only';
import { database } from '@/lib/database';
import { captureOperationalError } from '@/lib/observability/report';
import { personalChatEnvironment } from '@/lib/personal-chat/environment';
import { personalEmailSettings, sendPersonalEmail } from '@/lib/personal-chat/email-transport';
import {
  portalDeepLink,
  portalInviteEmail,
  portalNoticeEmail,
  type PortalNoticeKind,
} from './emails';
import type { PortalInvitationDelivery } from './contracts';

/** Minimum interval between rapid message, proposal-reply or task notice e-mails for the same (office, client). */
export const PORTAL_NOTICE_DEBOUNCE_MINUTES = 15;

const DEBOUNCE_COLUMNS: Partial<Record<PortalNoticeKind, string>> = {
  message: 'last_message_notice_at',
  // The office's answers on a proposal are messages too: one notice per burst, shared with the conversation's.
  'proposal-reply': 'last_message_notice_at',
  task: 'last_task_notice_at',
};

/** The public origin of the links in the e-mails; the same one the other messages use (docs/mensagens.md). */
const origin = () => (personalChatEnvironment().BETTER_AUTH_URL || process.env.BETTER_AUTH_URL || 'http://localhost:3000').replace(/\/+$/, '');

type Target = { accessId: string; email: string; officeName: string; clientName: string };
async function target(officeId: string, clientId: string, active: boolean): Promise<Target | undefined> {
  return database.prepare(`SELECT p.id AS accessId,p.email,o.name AS officeName,c.name AS clientName FROM client_portal_access p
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
 * A short e-mail to an active client: something is waiting in the portal, linking straight to the
 * relevant section (and item, when available). Rapid `message` or `task` notices for the same
 * `(office, client)` are debounced in Postgres for 15 minutes so bursts never flood the inbox.
 */
export async function noticeClient(
  officeId: string,
  clientId: string,
  kind: PortalNoticeKind,
  options?: { itemId?: string | null; accessId?: string; email?: string; deadline?: string },
) {
  const column = DEBOUNCE_COLUMNS[kind] ?? null;
  let claimedAt: string | null = null;
  const releaseClaim = async () => {
    if (!column || !claimedAt) return;
    await database.prepare(`UPDATE client_portal_access SET ${column}=NULL WHERE office_id=? AND client_id=? AND ${column}=?::timestamptz`)
      .run(officeId, clientId, claimedAt).catch(() => undefined);
  };
  try {
    if (!personalEmailSettings()) return;
    const access = await target(officeId, clientId, true);
    if (!access || (options?.accessId && access.accessId !== options.accessId)
      || (options?.email && access.email.toLowerCase() !== options.email)) return;
    if (column) {
      const claimed = await database.prepare(
        `UPDATE client_portal_access
         SET ${column}=date_trunc('milliseconds', clock_timestamp())
         WHERE office_id=? AND client_id=? AND revoked_at IS NULL AND accepted_at IS NOT NULL
           AND (${column} IS NULL OR ${column}<=clock_timestamp() - make_interval(mins => ?))
         RETURNING ${column} AS claimedAt`,
      ).get<{ claimedAt: string }>(officeId, clientId, PORTAL_NOTICE_DEBOUNCE_MINUTES);
      if (!claimed) return;
      claimedAt = claimed.claimedAt;
    }
    const url = portalDeepLink(origin(), kind, { accessId: access.accessId, itemId: options?.itemId });
    const result = await sendPersonalEmail({
      to: access.email,
      ...portalNoticeEmail({ kind, officeName: access.officeName, clientName: access.clientName, url, deadline: options?.deadline }),
    });
    if (result.state !== 'accepted') {
      await releaseClaim();
      captureOperationalError(new Error('Portal notice email was not accepted.'), 'client-portal.notice-email', { code: result.code, kind });
    }
    return result;
  } catch {
    await releaseClaim();
    captureOperationalError(new Error('Portal notice email failed.'), 'client-portal.notice-email', { kind });
  }
}
