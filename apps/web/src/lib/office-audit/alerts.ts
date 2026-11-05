import { randomUUID } from 'node:crypto';
import type { Database } from '@/lib/db/types';
import { captureOperationalError } from '@/lib/observability/report';
import { recordAudit, type AuditEvent } from './record';

/*
 * Security alerts (docs/plano-auditoria-escritorio.md, frente 6), evaluated as each event is
 * written: no separate job. An alert is a notification in the app (and an e-mail where it says
 * so), and is itself an event of the trail, by the platform.
 */

/** The limits, in one place so a test or an operator can read them. */
export const securityAlertLimits = {
  signInFailures: { count: 5, minutes: 15 },
  bulkDownload: { count: 30, minutes: 10 },
};

export type SecurityAlertRule = 'new_device' | 'sign_in_failures' | 'bulk_download' | 'password_changed';
const notificationTypes: Partial<Record<SecurityAlertRule, string>> = {
  new_device: 'system.security.new_device',
  sign_in_failures: 'system.security.sign_in_failures',
  bulk_download: 'system.security.bulk_download',
};
const bulkActions = ['vault.document_downloaded', 'vault.document_link', 'office.exported'];

type Writer = Pick<Database, 'prepare'>;

async function countSince(db: Writer, event: AuditEvent, actions: string[], minutes: number) {
  const row = await db.prepare(`SELECT count(*)::int AS total FROM office_audit_event
    WHERE office_id=? AND actor_user_id=? AND action = ANY(?::text[]) AND occurred_at > clock_timestamp() - (?::integer * INTERVAL '1 minute')`)
    .get<{ total: number }>(event.officeId, event.actorUserId, actions, minutes);
  return row?.total ?? 0;
}

async function notify(db: Writer, event: AuditEvent, rule: SecurityAlertRule, count?: number) {
  const recipient = event.actorUserId!;
  const type = notificationTypes[rule];
  if (type) {
    const id = randomUUID(), now = new Date().toISOString();
    // One alert per rule and window: the dedupe key carries the rule and the quarter hour.
    const window = Math.floor(Date.now() / (15 * 60_000));
    await db.prepare(`INSERT INTO notification_event (
      id,office_id,event_type,payload_version,source_kind,source_id,source_version,actor_user_id,
      intended_recipients_json,data_json,dedupe_key,historical,push_eligible,created_at,expires_at
    ) VALUES (?,?,?,1,'system',?,NULL,NULL,?,?,?,0,1,?,NULL) ON CONFLICT(office_id,dedupe_key) DO NOTHING`).run(
      id, event.officeId, type, id, JSON.stringify([recipient]), JSON.stringify({ count: count ?? null }),
      `security:${rule}:${recipient}:${rule === 'new_device' ? (event.request?.deviceId ?? id) : window}`, now);
  }
  await recordAudit(db, { officeId: event.officeId, action: 'security.alert_sent', actorKind: 'system', actorUserId: recipient,
    details: { rule, ...(count !== undefined ? { count } : {}) }, request: { ipAddress: null, region: null, userAgent: null, deviceId: null, requestId: event.request?.requestId ?? null } });
}

async function email(db: Writer, userId: string, message: { subject: string; text: string }) {
  const { personalEmailSettings, sendPersonalEmail } = await import('@/lib/personal-chat/email-transport');
  if (!personalEmailSettings()) return false;
  const user = await db.prepare('SELECT email FROM "user" WHERE id=?').get<{ email: string }>(userId);
  if (!user) return false;
  const html = message.text.split('\n\n').map(paragraph => `<p>${paragraph.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`).join('');
  const result = await sendPersonalEmail({ to: user.email, subject: message.subject, text: message.text, html });
  if (result.state !== 'accepted') captureOperationalError(new Error('Security alert email was not accepted.'), 'office-audit.alert-email', { code: result.code });
  return result.state === 'accepted';
}

export async function evaluateAlerts(db: Writer, event: AuditEvent) {
  if (!event.actorUserId || event.actorKind === 'system') return;
  const details = (event.details ?? {}) as Record<string, unknown>;
  if (event.action === 'auth.sign_in' && details.newDevice) {
    await notify(db, event, 'new_device');
    await email(db, event.actorUserId, { subject: 'Novo acesso à sua conta no Tensor Jud',
      text: `Sua conta no Tensor Jud foi acessada de um novo dispositivo${event.request?.userAgent ? ` (${(await import('./request')).browserFamily(event.request.userAgent)})` : ''}.\n\nSe foi você, não precisa fazer nada. Se não foi, entre no Tensor Jud, troque sua senha em Perfil e encerre as outras sessões em Perfil > Sessões e dispositivos.` });
    return;
  }
  if (event.action === 'auth.sign_in_failed') {
    const { count, minutes } = securityAlertLimits.signInFailures;
    // Exactly at the limit, so a longer run of failures sends one alert, not one per attempt.
    if (await countSince(db, event, ['auth.sign_in_failed'], minutes) === count) await notify(db, event, 'sign_in_failures', count);
    return;
  }
  if (bulkActions.includes(event.action)) {
    const { count, minutes } = securityAlertLimits.bulkDownload;
    if (await countSince(db, event, bulkActions, minutes) === count + 1) await notify(db, event, 'bulk_download', count + 1);
    return;
  }
  if (event.action === 'auth.password_changed' || event.action === 'auth.password_reset') {
    const sent = await email(db, event.actorUserId, { subject: 'A senha da sua conta no Tensor Jud foi trocada',
      text: 'A senha da sua conta no Tensor Jud acabou de ser trocada.\n\nSe foi você, não precisa fazer nada. Se não foi, redefina a senha pela opção "Esqueci minha senha" na entrada do Tensor Jud e responda a este e-mail para avisar a equipe.' });
    if (sent) await recordAudit(db, { officeId: event.officeId, action: 'security.alert_sent', actorKind: 'system', actorUserId: event.actorUserId,
      details: { rule: 'password_changed' }, request: { ipAddress: null, region: null, userAgent: null, deviceId: null, requestId: event.request?.requestId ?? null } });
  }
}
