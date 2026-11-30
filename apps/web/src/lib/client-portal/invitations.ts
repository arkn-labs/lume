import { createHash, randomUUID } from 'node:crypto';
import type { Database } from '@/lib/database';
import { CapabilityError } from '@/lib/capabilities/errors';
import { aclTransaction } from '@/lib/acl-transaction';
import { notifyOffice } from './office-events';

export const invitationHash = (token: string) => createHash('sha256').update(token).digest('hex');

export async function portalInvitation(db: Pick<Database, 'prepare'>, token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new CapabilityError('NOT_FOUND', 'Convite inválido ou expirado. Peça um novo convite ao escritório.');
  const row = await db.prepare(`SELECT p.id,p.email,c.name AS clientName,o.name AS officeName
    FROM client_portal_access p JOIN crm_client c ON c.office_id=p.office_id AND c.id=p.client_id JOIN office o ON o.id=p.office_id
    WHERE p.token_hash=? AND p.expires_at>clock_timestamp() AND p.revoked_at IS NULL AND p.accepted_at IS NULL`)
    .get<{ id: string; email: string; clientName: string; officeName: string }>(invitationHash(token));
  if (!row) throw new CapabilityError('NOT_FOUND', 'Convite inválido ou expirado. Peça um novo convite ao escritório.');
  return row;
}

/** True when this address has an active portal access or a valid unexpired invitation. */
export async function hasEligiblePortalAccess(db: Pick<Database, 'prepare'>, email: string): Promise<boolean> {
  const row = await db.prepare(
    `SELECT 1 FROM client_portal_access
     WHERE lower(email)=lower(?) AND revoked_at IS NULL AND (accepted_at IS NOT NULL OR expires_at>clock_timestamp())
     LIMIT 1`,
  ).get(email);
  return Boolean(row);
}

/** Returns the client's display name for an invited or active portal access, if any. */
export async function invitedClientName(db: Pick<Database, 'prepare'>, email: string): Promise<string | undefined> {
  const row = await db.prepare(
    `SELECT c.name FROM client_portal_access p
     JOIN crm_client c ON c.office_id=p.office_id AND c.id=p.client_id
     WHERE lower(p.email)=lower(?) AND p.revoked_at IS NULL AND (p.accepted_at IS NOT NULL OR p.expires_at>clock_timestamp())
     ORDER BY p.created_at DESC LIMIT 1`,
  ).get<{ name: string }>(email);
  return row?.name;
}

/** A signed-in person accepts with a live portal session; an activation without one is refused. */
async function assertPortalSession(tx: Pick<Database, 'prepare'>, userId: string, session?: { id: string; signal?: AbortSignal }) {
  session?.signal?.throwIfAborted();
  if (session && !await tx.prepare("SELECT 1 FROM session WHERE id=? AND userId=? AND realm='portal' AND expiresAt>clock_timestamp() FOR SHARE").get(session.id, userId))
    throw new CapabilityError('UNAUTHENTICATED', 'Sua sessão foi encerrada. Entre novamente para continuar.');
}

export async function acceptPortalInvitation(db: Pick<Database, 'prepare'>, token: string, user: { id: string; email: string }, session?: { id: string; signal?: AbortSignal }) {
  const invitation = await portalInvitation(db, token);
  await aclTransaction(async tx => {
    const access = await tx.prepare('SELECT office_id,client_id FROM client_portal_access WHERE id=?').get<{ office_id: string; client_id: string }>(invitation.id);
    if (!access) throw new CapabilityError('NOT_FOUND', 'Convite inválido ou expirado.');
    await tx.prepare('SELECT id FROM crm_client WHERE office_id=? AND id=? FOR UPDATE').get(access.office_id, access.client_id);
    await assertPortalSession(tx, user.id, session);
    const result = await tx.prepare(`UPDATE client_portal_access SET user_id=?,accepted_at=CURRENT_TIMESTAMP,last_access_at=CURRENT_TIMESTAMP,token_hash=NULL,expires_at=NULL,updated_at=CURRENT_TIMESTAMP
      WHERE id=? AND token_hash=? AND lower(email)=lower(?) AND expires_at>clock_timestamp() AND revoked_at IS NULL AND accepted_at IS NULL`)
      .run(user.id, invitation.id, invitationHash(token), user.email);
    if (!result.changes) throw new CapabilityError('NOT_FOUND', 'Convite inválido, expirado ou destinado a outro e-mail.');
    // Invite links can be copied or self-minted by an office without proving e-mail ownership, so
    // accepting one never flips emailVerified for an existing account (e-mail OTP proves ownership).
    await assertPortalSession(tx, user.id, session);
    // Only reached after a live portal session exists for this client.
    await notifyOffice(tx, { officeId: access.office_id, clientId: access.client_id, clientName: invitation.clientName, event: 'portal.access.activated', dedupeKey: `portal:activated:${invitation.id}:${randomUUID()}` });
  });
}

/**
 * Activates pending unexpired invitations for a brand-new portal account created via 6-digit OTP
 * sign-in (when the client went directly to `/client/sign-in` instead of clicking the invite link).
 * Requires an active portal session so the office is only notified once the client is actually in.
 */
export async function activatePendingInvitationsForEmail(
  db: Pick<Database, 'prepare'>,
  user: { id: string; email: string },
  session: { id: string; signal?: AbortSignal },
) {
  await aclTransaction(async tx => {
    const pending = await tx.prepare(
      `SELECT p.id, p.office_id, p.client_id, c.name AS clientName
       FROM client_portal_access p
       JOIN crm_client c ON c.office_id=p.office_id AND c.id=p.client_id
       WHERE lower(p.email)=lower(?) AND p.revoked_at IS NULL AND p.accepted_at IS NULL AND p.expires_at>clock_timestamp()
       ORDER BY p.created_at ASC`,
    ).all<{ id: string; office_id: string; client_id: string; clientName: string }>(user.email);
    if (!pending.length) return;
    await assertPortalSession(tx, user.id, session);
    for (const row of pending) {
      await tx.prepare('SELECT id FROM crm_client WHERE office_id=? AND id=? FOR UPDATE').get(row.office_id, row.client_id);
      const result = await tx.prepare(
        `UPDATE client_portal_access
         SET user_id=?, accepted_at=CURRENT_TIMESTAMP, last_access_at=CURRENT_TIMESTAMP, token_hash=NULL, expires_at=NULL, updated_at=CURRENT_TIMESTAMP
         WHERE id=? AND lower(email)=lower(?) AND expires_at>clock_timestamp() AND revoked_at IS NULL AND accepted_at IS NULL`,
      ).run(user.id, row.id, user.email);
      if (!result.changes) continue;
      await assertPortalSession(tx, user.id, session);
      await notifyOffice(tx, {
        officeId: row.office_id,
        clientId: row.client_id,
        clientName: row.clientName,
        event: 'portal.access.activated',
        dedupeKey: `portal:activated:${row.id}:${randomUUID()}`,
      });
    }
    await tx.prepare('UPDATE "user" SET "emailVerified"=true WHERE id=? AND "emailVerified"=false').run(user.id);
  });
}
