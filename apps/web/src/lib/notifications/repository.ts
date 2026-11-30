import 'server-only';
import { randomUUID } from 'node:crypto';
import { database as defaultDatabase, type BoundStatement, type Database } from '@/lib/database';
import type { WorkspaceContext } from '@/lib/application/context';
import { NotificationRequestError, type NativePushDeviceInput, type NotificationCategory, type NotificationEventType, type NotificationPreferenceInput, type NotificationView, type PushSubscriptionInput } from '@k5/contracts/notifications/contracts';
import { categoryForEvent, eventCopy, isTimeZone, PHONE_ONLY_EVENTS } from './policy';
import {
  encryptNativeDevice, encryptPushSubscription, endpointHash, nativeDeviceHash, nativeTransport, publicPushConfiguration,
  validatePushSubscription, type PushTransport,
} from './subscriptions';
import { calendarHref, clientHref, officeHref } from '@k5/contracts/office-routes';

// Phone-only events never enter the inbox list or its unread count; the names are this file's constants, not input.
const inboxEvents = `e.event_type NOT IN (${PHONE_ONLY_EVENTS.map(type => `'${type}'`).join(',')})`;
const notificationAccess = `(e.source_kind<>'activity' AND e.office_id=r.office_id OR e.source_kind='activity' AND lume_activity_notification_allowed(e.source_id,r.user_id,e.event_type,e.source_version,e.data_json))`;

type NotificationRow = {
  id: string;
  event_type: NotificationEventType;
  data_json: string;
  created_at: string;
  read_at: string | null;
};

type PreferenceRow = {
  timezone: string;
  quiet_enabled: number;
  quiet_start: string | null;
  quiet_end: string | null;
  push_enabled: number;
  categories_json: string;
  revocation_generation: number;
};

function noStore<T extends Response>(response: T): T {
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export { noStore };

export async function ensureNotificationDefaults(context: WorkspaceContext, db: Database = defaultDatabase) {
  await db.batch([
    db.prepare('INSERT INTO notification_rollout(office_id) VALUES(?) ON CONFLICT(office_id) DO NOTHING').bind(context.officeId),
    db.prepare('INSERT INTO notification_preference(office_id,user_id) VALUES(?,?) ON CONFLICT(office_id,user_id) DO NOTHING').bind(context.officeId, context.userId),
  ]);
}

function encodeCursor(createdAt: string, id: string) {
  return Buffer.from(JSON.stringify([createdAt, id])).toString('base64url');
}

function decodeCursor(value: string | undefined): [string, string] | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (!Array.isArray(parsed) || parsed.length !== 2 || parsed.some((part) => typeof part !== 'string')) return null;
    return parsed as [string, string];
  } catch { return null; }
}

function parseData(value: string): Record<string, unknown> {
  try {
    const data = JSON.parse(value);
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  } catch { return {}; }
}

function toView(row: NotificationRow, userId: string): NotificationView {
  const data = parseData(row.data_json);
  const copy = eventCopy(row.event_type, data, userId);
  return {
    id: row.id,
    eventType: row.event_type,
    category: categoryForEvent(row.event_type),
    ...copy,
    createdAt: row.created_at,
    readAt: row.read_at,
    href: `/api/notifications/${encodeURIComponent(row.id)}/open`,
  };
}

export async function listNotifications(context: WorkspaceContext, input: {
  unreadOnly: boolean; archived?: boolean; cursor?: string; limit: number;
}, db: Database = defaultDatabase) {
  await ensureNotificationDefaults(context, db);
  const rollout = await db.prepare('SELECT inbox_enabled FROM notification_rollout WHERE office_id=?')
    .get<{ inbox_enabled: number }>(context.officeId);
  if (!rollout?.inbox_enabled) return { notifications: [], nextCursor: null };
  // The inbox holds what is still unread; anything read or archived moves to "Arquivadas".
  const clauses = ['r.office_id=?', 'r.user_id=?', notificationAccess, inboxEvents,
    input.archived ? '(r.read_at IS NOT NULL OR r.archived_at IS NOT NULL)' : 'r.archived_at IS NULL'];
  const params: unknown[] = [context.officeId, context.userId];
  if (input.unreadOnly && !input.archived) clauses.push('r.read_at IS NULL');
  const cursor = decodeCursor(input.cursor);
  if (input.cursor && !cursor) throw new NotificationRequestError(400, 'Cursor de notificações inválido.');
  if (cursor) {
    clauses.push('(r.created_at < ? OR (r.created_at = ? AND r.event_id < ?))');
    params.push(cursor[0], cursor[0], cursor[1]);
  }
  const rows = await db.prepare(`SELECT r.event_id AS id,e.event_type,e.data_json,r.created_at,r.read_at
    FROM notification_recipient r JOIN notification_event e ON e.id=r.event_id
    WHERE ${clauses.join(' AND ')} ORDER BY r.created_at DESC,r.event_id DESC LIMIT ?`)
    .all<NotificationRow>(...params, input.limit + 1);
  const hasMore = rows.length > input.limit;
  const page = hasMore ? rows.slice(0, input.limit) : rows;
  const last = page.at(-1);
  return {
    notifications: page.map((row) => toView(row, context.userId)),
    nextCursor: hasMore && last ? encodeCursor(last.created_at, last.id) : null,
  };
}

export async function unreadCount(context: WorkspaceContext, db: Database = defaultDatabase) {
  const defaults = await db.prepare(`SELECT 1 FROM notification_rollout ro
    JOIN notification_preference p ON p.office_id=ro.office_id
    WHERE ro.office_id=? AND p.user_id=?`).get(context.officeId, context.userId);
  if (!defaults) await ensureNotificationDefaults(context, db);
  const row = await db.prepare(`SELECT count(*) AS total FROM notification_recipient r
    JOIN notification_rollout ro ON ro.office_id=r.office_id AND ro.inbox_enabled=1
    JOIN notification_event e ON e.id=r.event_id
    WHERE ${notificationAccess} AND ${inboxEvents} AND r.office_id=? AND r.user_id=? AND r.read_at IS NULL AND r.archived_at IS NULL`)
    .get<{ total: number }>(context.officeId, context.userId);
  return Number(row?.total ?? 0);
}

export async function markNotificationRead(context: WorkspaceContext, eventId: string, db: Database = defaultDatabase) {
  const now = new Date().toISOString();
  const results = await db.batch([
    db.prepare(`UPDATE notification_recipient SET read_at=COALESCE(read_at,?)
      WHERE event_id=? AND office_id=? AND user_id=?`).bind(now, eventId, context.officeId, context.userId),
    db.prepare(`UPDATE notification_delivery SET state='cancelled',updated_at=?
      WHERE event_id=? AND office_id=? AND user_id=? AND state IN ('pending','retry')`).bind(now, eventId, context.officeId, context.userId),
  ]);
  return results[0].changes > 0;
}

export async function markAllNotificationsRead(context: WorkspaceContext, cutoff: { createdAt: string; id: string }, db: Database = defaultDatabase) {
  const now = new Date().toISOString();
  const where = `office_id=? AND user_id=? AND read_at IS NULL AND archived_at IS NULL
    AND (created_at < ? OR (created_at = ? AND event_id <= ?))`;
  const statements: BoundStatement[] = [
    db.prepare(`UPDATE notification_delivery SET state='cancelled',updated_at=?
      WHERE office_id=? AND user_id=? AND state IN ('pending','retry')
        AND event_id IN (SELECT event_id FROM notification_recipient WHERE ${where})`)
      .bind(now, context.officeId, context.userId, context.officeId, context.userId, cutoff.createdAt, cutoff.createdAt, cutoff.id),
    db.prepare(`UPDATE notification_recipient SET read_at=? WHERE ${where}`)
      .bind(now, context.officeId, context.userId, cutoff.createdAt, cutoff.createdAt, cutoff.id),
  ];
  return (await db.batch(statements))[1].changes;
}

export async function archiveNotification(context: WorkspaceContext, eventId: string, db: Database = defaultDatabase) {
  const now = new Date().toISOString();
  const results = await db.batch([
    db.prepare(`UPDATE notification_recipient SET archived_at=COALESCE(archived_at,?),read_at=COALESCE(read_at,?)
      WHERE event_id=? AND office_id=? AND user_id=?`).bind(now, now, eventId, context.officeId, context.userId),
    db.prepare(`UPDATE notification_delivery SET state='cancelled',updated_at=?
      WHERE event_id=? AND office_id=? AND user_id=? AND state IN ('pending','retry')`).bind(now, eventId, context.officeId, context.userId),
  ]);
  return results[0].changes > 0;
}

export async function deleteAllNotifications(context: WorkspaceContext, db: Database = defaultDatabase) {
  return (await db.prepare('DELETE FROM notification_recipient WHERE office_id=? AND user_id=?')
    .run(context.officeId, context.userId)).changes;
}

function preferenceView(row: PreferenceRow) {
  return {
    timezone: row.timezone,
    quietEnabled: Boolean(row.quiet_enabled),
    quietStart: row.quiet_start,
    quietEnd: row.quiet_end,
    pushEnabled: Boolean(row.push_enabled),
    categories: { honorarios: true, ...JSON.parse(row.categories_json) } as Record<NotificationCategory, boolean>,
    authorizationGeneration: row.revocation_generation,
  };
}

export async function getNotificationPreferences(context: WorkspaceContext, db: Database = defaultDatabase) {
  await ensureNotificationDefaults(context, db);
  const row = await db.prepare(`SELECT timezone,quiet_enabled,quiet_start,quiet_end,push_enabled,
    categories_json,revocation_generation FROM notification_preference WHERE office_id=? AND user_id=?`)
    .get<PreferenceRow>(context.officeId, context.userId);
  return preferenceView(row!);
}

export async function updateNotificationPreferences(context: WorkspaceContext, input: NotificationPreferenceInput, db: Database = defaultDatabase) {
  const current = await getNotificationPreferences(context, db);
  const timezone = input.timezone ?? current.timezone;
  if (!isTimeZone(timezone)) throw new NotificationRequestError(400, 'Fuso horário inválido.');
  const quietEnabled = input.quietEnabled ?? current.quietEnabled;
  const quietStart = input.quietStart === undefined ? current.quietStart : input.quietStart;
  const quietEnd = input.quietEnd === undefined ? current.quietEnd : input.quietEnd;
  if (quietEnabled && (!quietStart || !quietEnd)) throw new NotificationRequestError(400, 'Informe o início e o fim do horário de silêncio.');
  const categories = { ...current.categories, ...input.categories };
  await db.prepare(`UPDATE notification_preference SET timezone=?,quiet_enabled=?,quiet_start=?,quiet_end=?,
    push_enabled=?,categories_json=?,channels_json=?,config_version=config_version+1,updated_at=?
    WHERE office_id=? AND user_id=?`).run(
      timezone, quietEnabled ? 1 : 0, quietStart, quietEnd,
      (input.pushEnabled ?? current.pushEnabled) ? 1 : 0, JSON.stringify(categories),
      JSON.stringify({ inbox: true, push: input.pushEnabled ?? current.pushEnabled }), new Date().toISOString(),
      context.officeId, context.userId,
    );
  return getNotificationPreferences(context, db);
}

export async function listPushSubscriptions(context: WorkspaceContext, db: Database = defaultDatabase) {
  return db.prepare(`SELECT id,device_id AS deviceId,device_label AS deviceLabel,transport,state,subscribed_at AS subscribedAt,
    revoked_at AS revokedAt,last_reconciled_at AS lastReconciledAt,vapid_key_id AS vapidKeyId
    FROM push_subscription WHERE office_id=? AND user_id=? ORDER BY last_reconciled_at DESC`)
    .all(context.officeId, context.userId);
}

/** What a browser or a phone stores to receive push; web, FCM and APNs share one table and one lifecycle. */
type StoredSubscription = {
  transport: PushTransport;
  deviceId: string;
  deviceLabel: string | null;
  hash: string;
  encrypted: string;
  vapidKeyId: string | null;
  authorizationGeneration: number;
};

/**
 * Saves a device's subscription for the signed-in person, as long as its authorization generation is current:
 * a sign-out raises the generation, so a request sent before it cannot bring the device back.
 * Returns false when the generation is stale.
 */
async function storeSubscription(context: WorkspaceContext, stored: StoredSubscription, db: Database) {
  await ensureNotificationDefaults(context, db);
  const owner = await db.prepare('SELECT office_id,user_id,state FROM push_subscription WHERE endpoint_hash=?')
    .get<{ office_id: string; user_id: string; state: string }>(stored.hash);
  const foreign = Boolean(owner) && (owner!.office_id !== context.officeId || owner!.user_id !== context.userId);
  if (foreign && owner!.state === 'active') {
    throw new NotificationRequestError(409, 'Este dispositivo está associado a outra conta. Saia dela antes de ativar as notificações.');
  }
  const now = new Date().toISOString();
  const existingDevice = await db.prepare(`SELECT id,endpoint_hash FROM push_subscription
    WHERE office_id=? AND user_id=? AND device_id=?`).get<{ id: string; endpoint_hash: string }>(context.officeId, context.userId, stored.deviceId);
  if (!existingDevice) {
    const active = await db.prepare(`SELECT count(*) AS total FROM push_subscription
      WHERE office_id=? AND user_id=? AND state='active'`).get<{ total: number }>(context.officeId, context.userId);
    if (Number(active?.total ?? 0) >= 10) throw new NotificationRequestError(429, 'Revogue um dispositivo antigo antes de ativar outro.');
  }
  if (foreign) {
    // The other account signed out or revoked this device, and a phone keeps its token across accounts.
    // Its row lets go of the token and keeps its history; a request with a stale generation releases nothing.
    await db.prepare(`UPDATE push_subscription SET endpoint_hash='released:'||id
      WHERE endpoint_hash=? AND state<>'active' AND NOT (office_id=? AND user_id=?)
      AND EXISTS(SELECT 1 FROM notification_preference WHERE office_id=? AND user_id=? AND revocation_generation=?)`)
      .run(stored.hash, context.officeId, context.userId, context.officeId, context.userId, stored.authorizationGeneration);
  }
  if (existingDevice && existingDevice.endpoint_hash !== stored.hash) {
    const result = await db.prepare(`UPDATE push_subscription SET device_label=?,endpoint_hash=?,encrypted_subscription=?,
      vapid_key_id=?,transport=?,auth_generation=?,state='active',revoked_at=NULL,last_error_code=NULL,last_reconciled_at=?
      WHERE id=? AND office_id=? AND user_id=? AND EXISTS(SELECT 1 FROM notification_preference
        WHERE office_id=? AND user_id=? AND revocation_generation=?)`).run(
      stored.deviceLabel, stored.hash, stored.encrypted, stored.vapidKeyId, stored.transport,
      stored.authorizationGeneration, now, existingDevice.id, context.officeId, context.userId,
      context.officeId, context.userId, stored.authorizationGeneration,
    );
    return result.changes > 0;
  }
  const result = await db.prepare(`INSERT INTO push_subscription(
    id,office_id,user_id,device_id,device_label,endpoint_hash,encrypted_subscription,vapid_key_id,transport,
    auth_generation,state,subscribed_at,last_reconciled_at
  ) SELECT ?,?,?,?,?,?,?,?,?,?, 'active',?,? FROM notification_preference
    WHERE office_id=? AND user_id=? AND revocation_generation=?
    ON CONFLICT(endpoint_hash) DO UPDATE SET
      device_id=excluded.device_id,device_label=excluded.device_label,
      encrypted_subscription=excluded.encrypted_subscription,vapid_key_id=excluded.vapid_key_id,transport=excluded.transport,
      auth_generation=excluded.auth_generation,state='active',revoked_at=NULL,last_error_code=NULL,
      last_reconciled_at=excluded.last_reconciled_at
    WHERE push_subscription.office_id=excluded.office_id AND push_subscription.user_id=excluded.user_id`)
    .run(randomUUID(), context.officeId, context.userId, stored.deviceId, stored.deviceLabel, stored.hash,
      stored.encrypted, stored.vapidKeyId, stored.transport, stored.authorizationGeneration, now, now,
      context.officeId, context.userId, stored.authorizationGeneration);
  return result.changes > 0;
}

export async function registerPushSubscription(context: WorkspaceContext, raw: PushSubscriptionInput, db: Database = defaultDatabase) {
  const input = validatePushSubscription(raw);
  const config = publicPushConfiguration();
  if (!config.available || input.vapidKeyId !== config.keyId) throw new NotificationRequestError(409, 'A configuração de push mudou. Atualize a página e tente novamente.');
  const stored = await storeSubscription(context, {
    transport: 'web', deviceId: input.deviceId, deviceLabel: input.deviceLabel ?? null, hash: endpointHash(input.endpoint),
    encrypted: encryptPushSubscription(input), vapidKeyId: input.vapidKeyId, authorizationGeneration: input.authorizationGeneration,
  }, db);
  if (!stored) throw new NotificationRequestError(409, 'A autorização deste dispositivo expirou. Atualize a página e tente novamente.');
  return { subscriptions: await listPushSubscriptions(context, db) };
}

/** Registers a phone of the native app; the same sign-out, preferences and cleanup apply as to a browser. */
export async function registerNativePushDevice(context: WorkspaceContext, input: NativePushDeviceInput, db: Database = defaultDatabase) {
  const transport = nativeTransport(input);
  const stored = await storeSubscription(context, {
    transport, deviceId: input.deviceId, deviceLabel: input.deviceLabel ?? null, hash: nativeDeviceHash(transport, input.token),
    encrypted: encryptNativeDevice(input), vapidKeyId: null, authorizationGeneration: input.authorizationGeneration,
  }, db);
  if (!stored) throw new NotificationRequestError(409, 'A autorização deste aparelho expirou. Feche e abra o app para tentar de novo.');
  return { subscriptions: await listPushSubscriptions(context, db) };
}

export async function revokePushSubscription(context: WorkspaceContext, id: string, db: Database = defaultDatabase) {
  const now = new Date().toISOString();
  const results = await db.batch([
    db.prepare(`UPDATE push_subscription SET state='revoked',revoked_at=?,last_reconciled_at=?
      WHERE id=? AND office_id=? AND user_id=? AND state='active'`).bind(now, now, id, context.officeId, context.userId),
    db.prepare(`UPDATE notification_delivery SET state='cancelled',updated_at=?
      WHERE subscription_id=? AND office_id=? AND user_id=? AND state IN ('pending','retry','leased')`).bind(now, id, context.officeId, context.userId),
  ]);
  return results[0].changes > 0;
}

export async function getCaseFollowState(context: WorkspaceContext, caseId: string, db: Database = defaultDatabase) {
  const row = await db.prepare(`SELECT EXISTS(
      SELECT 1 FROM notification_follow f
      JOIN vault_case c ON c.office_id=f.office_id AND c.id=f.case_id AND c.deleted_at IS NULL
      WHERE f.office_id=? AND f.case_id=? AND f.user_id=? AND f.ended_at IS NULL
    ) AS following`).get<{ following: number }>(context.officeId, caseId, context.userId);
  return Boolean(row?.following);
}

export async function setCaseFollowState(context: WorkspaceContext, caseId: string, following: boolean, db: Database = defaultDatabase) {
  const now = new Date().toISOString();
  if (following) {
    await db.prepare(`INSERT INTO notification_follow(id,office_id,case_id,user_id,started_at)
      SELECT ?,?,?,?,? FROM vault_case c
      WHERE c.office_id=? AND c.id=? AND c.deleted_at IS NULL
        AND EXISTS(SELECT 1 FROM office_member m WHERE m.office_id=c.office_id AND m.user_id=?) ON CONFLICT DO NOTHING`)
      .run(randomUUID(), context.officeId, caseId, context.userId, now,
        context.officeId, caseId, context.userId);
  } else {
    await db.prepare(`UPDATE notification_follow SET ended_at=?
      WHERE office_id=? AND case_id=? AND user_id=? AND ended_at IS NULL`)
      .run(now, context.officeId, caseId, context.userId);
  }
  return { following: await getCaseFollowState(context, caseId, db) };
}

export function pushConfigurationView() {
  const value = publicPushConfiguration();
  return { available: value.available, publicKey: value.available ? value.publicKey : null, keyId: value.available ? value.keyId : null };
}

export async function resolveNotificationDestination(context: WorkspaceContext, eventId: string, db: Database = defaultDatabase) {
  const row = await db.prepare(`SELECT e.source_kind,e.source_id,e.event_type,e.office_id,e.data_json FROM notification_recipient r
    JOIN notification_event e ON e.id=r.event_id
    WHERE r.event_id=? AND r.office_id=? AND r.user_id=? AND ${notificationAccess}`)
    .get<{ source_kind: string; source_id: string | null; event_type: string; office_id: string; data_json: string }>(eventId, context.officeId, context.userId);
  if (!row) return null;
  await markNotificationRead(context, eventId, db);
  if (row.event_type.startsWith('portal.')) {
    // The client's page, on the tab of what happened. The client is read back in this office before the link is given.
    const clientId = parseData(row.data_json).clientId;
    if (typeof clientId === 'string' && await db.prepare('SELECT 1 FROM crm_client WHERE office_id=? AND id=?').get(context.officeId, clientId)) {
      const tab = row.event_type === 'portal.message.received' ? 'mensagens' : row.event_type === 'portal.document.signed' || row.event_type === 'portal.file.uploaded' ? 'documentos' : row.event_type === 'portal.task.completed' ? 'pendencias' : 'acesso';
      return `${clientHref(clientId)}?portal=${tab}`;
    }
  }
  if (row.event_type === 'system.feedback.resolved') return '/app/command-center?feedback=relatos';
  if (row.event_type.startsWith('system.security.')) return row.event_type === 'system.security.new_device' ? '/app/profile#profile-sessions' : officeHref('activity', { categoria: 'acesso' });
  if (row.source_kind === 'honorario' && row.source_id) {
    const installment = await db.prepare(`SELECT a.id FROM honorario_installment i JOIN honorario_agreement a ON a.office_id=i.office_id AND a.id=i.agreement_id
      WHERE i.id=? AND i.office_id=? AND a.created_by=?`).get<{ id: string }>(row.source_id, context.officeId, context.userId);
    if (installment) return `/app/honorarios?agreementId=${encodeURIComponent(installment.id)}`;
  }
  if (row.source_kind === 'activity' && row.source_id) {
    const activity = await db.prepare('SELECT case_id,visibility FROM agenda_activity WHERE id=? AND office_id=? AND lume_activity_visible(id,?)')
      .get<{ case_id: string | null; visibility: string }>(row.source_id,row.office_id,context.userId);
    if (activity?.visibility === 'case') return '/app/vault/cases/'+encodeURIComponent(activity.case_id!)+'?section=tasks&task='+encodeURIComponent(row.source_id);
    if (activity) return calendarHref('tasks', { activityId: row.source_id });
  }
  if (row.source_kind === 'case' && row.source_id && await db.prepare('SELECT 1 FROM vault_case WHERE id=? AND office_id=? AND deleted_at IS NULL').get(row.source_id, context.officeId)) {
    return `/app/vault/cases/${encodeURIComponent(row.source_id)}`;
  }
  if (row.source_kind === 'document' && row.source_id && await db.prepare('SELECT 1 FROM vault_document WHERE id=? AND office_id=? AND deleted_at IS NULL').get(row.source_id, context.officeId)) {
    return `/app/vault?documentId=${encodeURIComponent(row.source_id)}`;
  }
  if (row.source_kind === 'artifact' && row.source_id && await db.prepare('SELECT 1 FROM ai_artifact WHERE id=? AND office_id=? AND user_id=?').get(row.source_id, context.officeId, context.userId)) {
    return `/app/documents/${encodeURIComponent(row.source_id)}`;
  }
  if (row.source_kind === 'judicial_alert' && row.source_id) {
    const judicial = await db.prepare(`SELECT l.case_id FROM judicial_alert a
      LEFT JOIN judicial_case_link l ON l.id=a.link_id AND l.office_id=a.office_id
      WHERE a.id=? AND a.office_id=?`).get<{ case_id: string | null }>(row.source_id, context.officeId);
    if (judicial?.case_id) return `/app/vault/cases/${encodeURIComponent(judicial.case_id)}`;
    if (await db.prepare(`SELECT 1 FROM judicial_alert a JOIN judicial_oab_match m
      ON m.publication_id=a.subject_id AND m.office_id=a.office_id
      WHERE a.id=? AND a.office_id=? AND m.watch_id IS NOT NULL LIMIT 1`).get(row.source_id,context.officeId))
      return '/app/publications';
    if (await db.prepare(`SELECT 1 FROM judicial_alert a JOIN judicial_sync_job j
      ON j.id=a.subject_id AND j.office_id=a.office_id WHERE a.id=? AND a.office_id=?
      AND a.subject_kind='job' AND j.request::jsonb->>'kind'='oab_watch'`).get(row.source_id,context.officeId))
      return '/app/publications';
  }
  if (row.source_kind === 'conversation' && row.source_id && await db.prepare('SELECT 1 FROM ai_conversation WHERE id=? AND office_id=? AND user_id=?')
    .get(row.source_id, context.officeId, context.userId)) {
    return `/app/command-center?conversationId=${encodeURIComponent(row.source_id)}`;
  }
  return '/app/notifications';
}
