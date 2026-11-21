
import 'server-only';
import { randomUUID } from 'node:crypto';
import type { Transaction } from '@/lib/database';
import { canonicalJson } from './engine/canonical-json';
import { readEnvelope, sha256, type EnvelopeKey } from './records';

type AuditFacts = {
  event: string;
  actorType: 'sender' | 'signer' | 'system';
  actorEmail?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
};

const auditColumns = `id, sequence, event, actor_type AS "actorType", actor_email AS "actorEmail", ip_address AS "ipAddress",
  user_agent AS "userAgent", metadata, created_at AS "createdAt", prev_hash AS "prevHash", hash`;
type AuditRow = Required<AuditFacts> & {
  id: string; sequence: number; createdAt: string; prevHash: string | null; hash: string;
};

export function readSignAudit(tx: Transaction, { officeId, envelopeId }: EnvelopeKey) {
  return tx.prepare(`SELECT ${auditColumns} FROM sign_audit_event WHERE office_id=? AND envelope_id=? ORDER BY sequence`)
    .all<AuditRow>(officeId, envelopeId);
}

// Only the envelope's identity enters the hash: callers may pass a wider key (a public signer
// carries signerId and tokenHash), and every reader checks the chain with these two fields.
export function hashSignAuditEvent({ officeId, envelopeId }: EnvelopeKey, event: Omit<AuditRow, 'hash'>) {
  return sha256(canonicalJson({ officeId, envelopeId, ...event }));
}

export function isSignAuditIntact(key: EnvelopeKey, trail: readonly AuditRow[]) {
  let previous: string | null = null;
  return trail.every(({ hash, ...event }, index) => {
    const valid = event.sequence === index + 1 && event.prevHash === previous && hashSignAuditEvent(key, event) === hash;
    previous = hash;
    return valid;
  });
}

/** The envelope row serializes all writers, including when the chain is still empty. */
export async function appendSignAudit(tx: Transaction, key: EnvelopeKey, facts: AuditFacts, at?: string) {
  await readEnvelope(tx, key, true);
  const last = await tx.prepare(`SELECT sequence, hash FROM sign_audit_event
    WHERE office_id=? AND envelope_id=? ORDER BY sequence DESC LIMIT 1`).get<{ sequence: number; hash: string }>(key.officeId, key.envelopeId);
  const createdAt = at ?? (await tx.prepare('SELECT clock_timestamp() AS "createdAt"').get<{ createdAt: string }>())?.createdAt;
  if (!createdAt) throw new Error('Relógio do banco indisponível.');
  const sequence = (last?.sequence ?? 0) + 1;
  const event = {
    // B2 sorts equal Unix seconds by id. Preserve append order in that certificate as well.
    id: `${String(sequence).padStart(10, '0')}-${randomUUID()}`, sequence, event: facts.event, actorType: facts.actorType,
    actorEmail: facts.actorEmail ?? null, ipAddress: facts.ipAddress ?? null, userAgent: facts.userAgent ?? null,
    metadata: facts.metadata ?? {}, createdAt, prevHash: last?.hash ?? null,
  };
  await tx.prepare(`INSERT INTO sign_audit_event (office_id,envelope_id,id,sequence,event,actor_type,actor_email,ip_address,user_agent,metadata,created_at,prev_hash,hash)
    VALUES (?,?,?,?,?,?,?,?,?,?::jsonb,?,?,?)`).run(key.officeId, key.envelopeId, event.id, event.sequence, event.event, event.actorType,
    event.actorEmail, event.ipAddress, event.userAgent, JSON.stringify(event.metadata), event.createdAt, event.prevHash, hashSignAuditEvent(key, event));
}
