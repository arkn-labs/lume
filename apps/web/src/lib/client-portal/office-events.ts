import { randomUUID } from 'node:crypto';
import type { Database } from '@/lib/database';

export type PortalOfficeEvent =
  | 'portal.message.received'
  | 'portal.document.signed'
  | 'portal.task.completed'
  | 'portal.access.activated'
  | 'portal.file.uploaded'
  | 'portal.proposal.answered'
  | 'portal.proposal.accepted'
  | 'portal.proposal.declined';

/**
 * An in-app notification for the office's people (Notificações). It carries the client's name and
 * the kind of event, never the text of a message or a document. Written in the caller's
 * transaction, so a signature or a message and its notice stand or fall together.
 */
export async function notifyOffice(
  db: Pick<Database, 'prepare'>,
  input: {
    officeId: string;
    clientId: string;
    clientName: string;
    event: PortalOfficeEvent;
    dedupeKey: string;
    fileKind?: 'upload' | 'proof';
    /** A fee proposal the event is about; the notification opens it. */
    quoteId?: string;
  },
) {
  const members = await db.prepare('SELECT user_id FROM office_member WHERE office_id=?').all<{ user_id: string }>(input.officeId);
  if (!members.length) return;
  const data: Record<string, unknown> = { clientId: input.clientId, clientName: input.clientName };
  if (input.fileKind) data.fileKind = input.fileKind;
  if (input.quoteId) data.quoteId = input.quoteId;
  await db.prepare(`INSERT INTO notification_event (
    id,office_id,event_type,payload_version,source_kind,source_id,source_version,actor_user_id,
    intended_recipients_json,data_json,dedupe_key,historical,push_eligible,created_at,expires_at
  ) VALUES (?,?,?,1,'system',?,NULL,NULL,?,?,?,0,1,?,NULL) ON CONFLICT(office_id,dedupe_key) DO NOTHING`).run(
    randomUUID(), input.officeId, input.event, input.clientId, JSON.stringify(members.map(member => member.user_id)),
    JSON.stringify(data), input.dedupeKey, new Date().toISOString());
}
