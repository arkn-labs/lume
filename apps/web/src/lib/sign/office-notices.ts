import 'server-only';
import { randomUUID } from 'node:crypto';
import type { Transaction } from '@/lib/database';
import type { Envelope, Signer } from './records';

/**
 * Notificações for the lawyer who sent the envelope, each time a signer signs or declines, by any
 * channel (portal or e-mailed link). Written in the signer's transaction, so the signature and its
 * notice stand or fall together. The last signature is one notice that says the PDF is being sealed,
 * never a second one for the same moment; the dedupe key keeps a repeated action from adding another.
 */
export async function noticeSignerOutcome(tx: Transaction, envelope: Envelope, signer: Signer, signers: Signer[], outcome: 'signed' | 'declined', at: string) {
  const members = (await tx.prepare('SELECT user_id FROM office_member WHERE office_id=?')
    .all<{ user_id: string }>(envelope.office_id)).map(row => row.user_id);
  if (!members.length) return;
  const recipients = members.includes(envelope.created_by) ? [envelope.created_by] : members;
  const signed = signers.filter(row => row.id !== signer.id && row.status === 'signed').length + (outcome === 'signed' ? 1 : 0);
  const data = {
    envelopeId: envelope.id, clientId: envelope.client_id, title: envelope.title, signerName: signer.name,
    signed, total: signers.length, ...(outcome === 'signed' && signed === signers.length ? { last: true } : {}),
  };
  await tx.prepare(`INSERT INTO notification_event (
    id,office_id,event_type,payload_version,source_kind,source_id,source_version,actor_user_id,
    intended_recipients_json,data_json,dedupe_key,historical,push_eligible,created_at,expires_at
  ) VALUES (?,?,?,1,'system',?,NULL,NULL,?,?,?,0,1,?,NULL) ON CONFLICT(office_id,dedupe_key) DO NOTHING`).run(
    randomUUID(), envelope.office_id, `sign.envelope.${outcome}`, envelope.id, JSON.stringify(recipients),
    JSON.stringify(data), `sign:${envelope.id}:${signer.id}:${outcome}`, at);
}
