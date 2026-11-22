import 'server-only';
import { randomUUID } from 'node:crypto';
import { aclTransaction } from '@/lib/acl-transaction';
import { database, type Transaction } from '@/lib/database';
import { CapabilityError } from '@/lib/capabilities/errors';
import type { WorkspaceContext } from '@/lib/application/context';
import { notifyOffice } from './office-events';
import { requireClientPortalAccess, requirePortalStaff, type ClientContext } from './service';
import * as work from './work-contracts';

/*
 * The conversation between one client and the office. There is one thread per client, keyed by the
 * office and the client of the session: the client never names a thread, and the office reaches
 * only the clients of its own office. This is not the Mensagens module (account to account).
 * `read_at` is the other side's reading: the office reads the client's messages, the client the office's.
 */
const THREAD = 200;
const HOURLY_LIMIT = 30;
const fields = `m.id,m.sender_kind AS "from",u.name AS "senderName",m.body,m.created_at AS "createdAt",m.read_at AS "readAt"`;

async function thread(db: Pick<Transaction, 'prepare'>, officeId: string, clientId: string, otherSide: 'client' | 'office') {
  const rows = await db.prepare(`SELECT * FROM (SELECT ${fields} FROM portal_message m JOIN "user" u ON u.id=m.sender_user_id
    WHERE m.office_id=? AND m.client_id=? ORDER BY m.created_at DESC,m.id DESC LIMIT ${THREAD}) recent ORDER BY "createdAt",id`).all<Record<string, unknown>>(officeId, clientId);
  const unread = await db.prepare("SELECT count(*)::int AS total FROM portal_message WHERE office_id=? AND client_id=? AND sender_kind=? AND read_at IS NULL").get<{ total: number }>(officeId, clientId, otherSide);
  return work.portalThreadDto.parse({ messages: rows, unread: unread?.total ?? 0 });
}

export async function officeThread(context: WorkspaceContext, clientId: string) {
  context = await requirePortalStaff(context, clientId);
  return thread(database, context.officeId, clientId, 'client');
}
export const officeMessageCounts = async (context: WorkspaceContext, clientId: string, db: Pick<Transaction, 'prepare'> = database) => {
  const row = await db.prepare(`SELECT count(*)::int AS total,count(*) FILTER (WHERE sender_kind='client' AND read_at IS NULL)::int AS unread FROM portal_message WHERE office_id=? AND client_id=?`)
    .get<{ total: number; unread: number }>(context.officeId, clientId);
  return { total: row?.total ?? 0, unread: row?.unread ?? 0 };
};
export async function clientUnreadMessages(officeId: string, clientId: string, db: Pick<Transaction, 'prepare'> = database) {
  const row = await db.prepare("SELECT count(*)::int AS total FROM portal_message WHERE office_id=? AND client_id=? AND sender_kind='office' AND read_at IS NULL").get<{ total: number }>(officeId, clientId);
  return row?.total ?? 0;
}

/** Opening the thread: the client's messages count as read by the office. */
export async function markOfficeRead(context: WorkspaceContext, clientId: string) {
  context = await requirePortalStaff(context, clientId, true);
  await database.prepare("UPDATE portal_message SET read_at=clock_timestamp() WHERE office_id=? AND client_id=? AND sender_kind='client' AND read_at IS NULL").run(context.officeId, clientId);
  return { read: true };
}

export async function sendOfficeMessage(context: WorkspaceContext, raw: unknown) {
  const input = work.sendOfficeMessageInput.parse(raw);
  context = await requirePortalStaff(context, input.clientId, true);
  return aclTransaction(async tx => {
    await requirePortalStaff(context, input.clientId, true, tx);
    if (!await tx.prepare('SELECT 1 FROM client_portal_access WHERE office_id=? AND client_id=? AND revoked_at IS NULL').get(context.officeId, input.clientId))
      throw new CapabilityError('CONFLICT', 'O acesso do cliente ao portal está desativado. Reative o acesso para conversar.');
    const id = randomUUID();
    await tx.prepare(`INSERT INTO portal_message(id,office_id,client_id,sender_kind,sender_user_id,body,idempotency_key) VALUES(?,?,?,'office',?,?,?)
      ON CONFLICT(office_id,client_id,sender_user_id,idempotency_key) DO NOTHING`).run(id, context.officeId, input.clientId, context.userId, input.body, input.idempotencyKey);
    const row = await tx.prepare('SELECT id,body FROM portal_message WHERE office_id=? AND client_id=? AND sender_user_id=? AND idempotency_key=?').get<{ id: string; body: string }>(context.officeId, input.clientId, context.userId, input.idempotencyKey);
    if (!row || row.body !== input.body) throw new CapabilityError('CONFLICT', 'Esta chave de envio já foi usada para outra mensagem.');
    return { id: row.id, created: row.id === id };
  });
}

export const clientThread = async (context: ClientContext, accessId: string) => {
  const access = await requireClientPortalAccess(context, accessId);
  const result = await thread(database, access.office_id, access.client_id, 'office');
  await requireClientPortalAccess(context, accessId);
  return result;
};

/** Opening the thread: the office's messages count as read by the client. */
export async function markClientRead(context: ClientContext, accessId: string) {
  return aclTransaction(async tx => {
    const access = await requireClientPortalAccess(context, accessId, tx, true);
    await tx.prepare("UPDATE portal_message SET read_at=clock_timestamp() WHERE office_id=? AND client_id=? AND sender_kind='office' AND read_at IS NULL").run(access.office_id, access.client_id);
    return { read: true };
  });
}

export async function sendClientMessage(context: ClientContext, accessId: string, raw: unknown) {
  const input = work.sendClientMessageInput.parse(raw);
  const access = await requireClientPortalAccess(context, accessId);
  return aclTransaction(async tx => {
    await requireClientPortalAccess(context, accessId, tx, true);
    const recent = await tx.prepare("SELECT count(*)::int AS total FROM portal_message WHERE office_id=? AND client_id=? AND sender_kind='client' AND created_at>clock_timestamp()-INTERVAL '1 hour'")
      .get<{ total: number }>(access.office_id, access.client_id);
    if ((recent?.total ?? 0) >= HOURLY_LIMIT) throw new CapabilityError('RATE_LIMITED', 'Muitas mensagens em pouco tempo. Aguarde alguns minutos.');
    const id = randomUUID();
    await tx.prepare(`INSERT INTO portal_message(id,office_id,client_id,sender_kind,sender_user_id,body,idempotency_key) VALUES(?,?,?,'client',?,?,?)
      ON CONFLICT(office_id,client_id,sender_user_id,idempotency_key) DO NOTHING`).run(id, access.office_id, access.client_id, context.userId, input.body, input.idempotencyKey);
    const row = await tx.prepare('SELECT id,body FROM portal_message WHERE office_id=? AND client_id=? AND sender_user_id=? AND idempotency_key=?').get<{ id: string; body: string }>(access.office_id, access.client_id, context.userId, input.idempotencyKey);
    if (!row || row.body !== input.body) throw new CapabilityError('CONFLICT', 'Esta chave de envio já foi usada para outra mensagem.');
    // One in-app notice per client and ten minutes: a burst of messages is one notification.
    if (row.id === id) await notifyOffice(tx, { officeId: access.office_id, clientId: access.client_id, clientName: access.client_name, event: 'portal.message.received',
      dedupeKey: `portal:message:${access.client_id}:${Math.floor(Date.now() / 600_000)}` });
    return { id: row.id };
  });
}
