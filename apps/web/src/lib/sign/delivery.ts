import 'server-only';
import { randomUUID } from 'node:crypto';
import { aclReadTransaction } from '@/lib/acl-transaction';
import { noticeClient } from '@/lib/client-portal/notify';
import { database, type Transaction } from '@/lib/database';
import { captureOperationalError } from '@/lib/observability/report';
import { personalEmailSettings, sendPersonalEmail, type EmailTransportResult } from '@/lib/personal-chat/email-transport';
import { portalDeepLink } from '@/lib/client-portal/emails';
import { SIGN_DOWNLOAD_DAYS, signDeadline, signDownloadEmail, signEmailOrigin, signerNoticeEmail } from './emails';
import { readCopyRecipients, readSigners, type EnvelopeKey } from './records';
import { newSignLinkHash, recoverSignLink, signKeyring } from './tokens';

export async function mintSignerLinks(tx: Transaction, key: EnvelopeKey, signers: Awaited<ReturnType<typeof readSigners>>) {
  const external = signers.filter(signer => !signer.portal_access_id);
  if (!external.length) return;
  const secret = signKeyring().current.key;
  const tokens = external.map(signer => {
    const nonce = randomUUID();
    return { id: signer.id, nonce, hash: newSignLinkHash('signer', key, nonce, secret) };
  });
  await tx.prepare(`UPDATE sign_signer s SET access_token_hash=t.hash,access_token_nonce=t.nonce
    FROM jsonb_to_recordset(?::jsonb) AS t(id text, nonce uuid, hash text)
    WHERE s.office_id=? AND s.envelope_id=? AND s.id=t.id AND s.portal_access_id IS NULL`)
    .run(JSON.stringify(tokens), key.officeId, key.envelopeId);
}

/** Every signer, the portal client included, gets the signed PDF by e-mail; the portal keeps it too. */
export async function enqueueSignDownloads(tx: Transaction, key: EnvelopeKey, completedAt: string) {
  const signers = await readSigners(tx, key);
  const copies = await readCopyRecipients(tx, key);
  if (!signers.length && !copies.length) return;
  const secret = signKeyring().current.key;
  const recipients = [
    ...signers.map(({ id }) => ({ signer_id: id, copy_recipient_id: null })),
    ...copies.map(({ id }) => ({ signer_id: null, copy_recipient_id: id })),
  ].map(recipient => {
    const id = randomUUID();
    return { ...recipient, id, hash: newSignLinkHash('download', key, id, secret) };
  });
  await tx.prepare(`INSERT INTO sign_download_token (office_id,envelope_id,id,signer_id,copy_recipient_id,token_hash,created_at,expires_at)
    SELECT ?,?,id,signer_id,copy_recipient_id,hash,?::timestamptz,?::timestamptz+make_interval(days=>?)
    FROM jsonb_to_recordset(?::jsonb) AS t(id text, signer_id text, copy_recipient_id text, hash text)
    ON CONFLICT DO NOTHING`).run(key.officeId, key.envelopeId, completedAt, completedAt, SIGN_DOWNLOAD_DAYS, JSON.stringify(recipients));
}

type SigningNotice = EnvelopeKey & {
  signerId: string; clientId: string; officeName: string; title: string; expiresAt: string | null;
  email: string; accessId: string | null; tokenHash: string | null; tokenNonce: string | null; previousReminder: string | null;
  kind: 'initial' | 'reminder' | 'deadline';
};

async function claimSigningNotice(scope?: EnvelopeKey) {
  return aclReadTransaction(async tx => {
    const row = await tx.prepare(`SELECT e.office_id AS "officeId",e.id AS "envelopeId",e.client_id AS "clientId",
      s.id AS "signerId",s.email,s.portal_access_id AS "accessId",s.access_token_hash AS "tokenHash",s.access_token_nonce AS "tokenNonce",
      s.last_reminded_at AS "previousReminder",o.name AS "officeName",e.title,e.expires_at AS "expiresAt",due.kind
      FROM sign_envelope e
      JOIN sign_signer s ON s.office_id=e.office_id AND s.envelope_id=e.id
      JOIN office o ON o.id=e.office_id
      LEFT JOIN client_portal_access a ON a.office_id=e.office_id AND a.client_id=e.client_id
        AND a.id=s.portal_access_id AND lower(a.email)=s.email AND a.revoked_at IS NULL AND a.accepted_at IS NOT NULL
      CROSS JOIN LATERAL (SELECT CASE
        WHEN s.notified_at IS NULL THEN 'initial'
        WHEN e.expires_at<=clock_timestamp()+interval '24 hours' AND s.expiry_notice_at IS NULL THEN 'deadline'
        WHEN s.reminder_count<3 AND coalesce(s.last_reminded_at,s.notified_at)<=clock_timestamp()-interval '72 hours' THEN 'reminder'
      END AS kind) due
      WHERE e.status IN ('sent','in_progress') AND (e.expires_at IS NULL OR e.expires_at>clock_timestamp())
        AND s.status IN ('pending','notified') AND (s.portal_access_id IS NULL OR a.id IS NOT NULL)
        AND (s.notice_retry_at IS NULL OR s.notice_retry_at<=clock_timestamp()) AND due.kind IS NOT NULL
        AND (due.kind<>'deadline' OR s.notified_at<=clock_timestamp()-interval '1 minute')
        AND NOT EXISTS (SELECT 1 FROM sign_signer prev WHERE prev.office_id=s.office_id AND prev.envelope_id=s.envelope_id
          AND prev.sign_order<s.sign_order AND prev.status<>'signed')
        ${scope ? 'AND e.office_id=? AND e.id=?' : ''}
      ORDER BY coalesce(s.last_reminded_at,s.notified_at,e.sent_at),e.id,s.sign_order,s.id
      LIMIT 1 FOR UPDATE OF e SKIP LOCKED`).get<SigningNotice>(...(scope ? [scope.officeId, scope.envelopeId] : []));
    if (!row) return null;
    const tokenNonce = row.tokenNonce ?? (row.accessId ? null : randomUUID());
    const tokenHash = row.tokenHash ?? (tokenNonce ? newSignLinkHash('signer', row, tokenNonce) : null);
    await tx.prepare(`UPDATE sign_signer SET status='notified',access_token_hash=?,access_token_nonce=?,
      notified_at=CASE WHEN ?='initial' THEN clock_timestamp() ELSE notified_at END,
      expiry_notice_at=CASE WHEN ?='deadline' THEN clock_timestamp() ELSE expiry_notice_at END,
      last_reminded_at=CASE WHEN ?='reminder' THEN clock_timestamp() ELSE last_reminded_at END,
      reminder_count=reminder_count+CASE WHEN ?='reminder' THEN 1 ELSE 0 END,
      notice_retry_at=clock_timestamp()+interval '1 minute' WHERE office_id=? AND envelope_id=? AND id=?`)
      .run(tokenHash, tokenNonce, row.kind, row.kind, row.kind, row.kind, row.officeId, row.envelopeId, row.signerId);
    return { ...row, tokenHash, tokenNonce };
  });
}

type ClaimedSigningNotice = NonNullable<Awaited<ReturnType<typeof claimSigningNotice>>>;
async function deliverSigningNotice(row: ClaimedSigningNotice) {
  if (row.accessId) {
    const kind = row.kind === 'reminder' ? 'signature-reminder' : row.kind === 'deadline' ? 'signature-deadline' : 'signature';
    return noticeClient(row.officeId, row.clientId, kind, {
      accessId: row.accessId, email: row.email, itemId: row.envelopeId,
      deadline: row.expiresAt ? signDeadline(row.expiresAt) : undefined,
    });
  }
  const token = row.tokenHash && row.tokenNonce && recoverSignLink('signer', row, row.tokenNonce, row.tokenHash);
  if (!token) return { state: 'failed', code: 'link_unavailable' } satisfies EmailTransportResult;
  return sendPersonalEmail({ to: row.email, ...signerNoticeEmail(row.kind, { ...row, token }) });
}

function reportDelivery(result: EmailTransportResult | undefined, operation: 'signature' | 'download' | 'portal-completion') {
  if (result && result.state !== 'accepted') {
    captureOperationalError(new Error('O envio do aviso de assinatura não foi confirmado.'), 'sign.notice', { operation, state: result.state });
  }
}

async function processSigningNotice(scope?: EnvelopeKey) {
  const row = await claimSigningNotice(scope);
  if (!row) return false;
  const result = await deliverSigningNotice(row);
  if (result?.state === 'retry') {
    await database.prepare(`UPDATE sign_signer SET
      status=CASE WHEN ?='initial' AND status='notified' THEN 'pending' ELSE status END,
      notified_at=CASE WHEN ?='initial' THEN NULL ELSE notified_at END,
      expiry_notice_at=CASE WHEN ?='deadline' THEN NULL ELSE expiry_notice_at END,
      last_reminded_at=CASE WHEN ?='reminder' THEN ?::timestamptz ELSE last_reminded_at END,
      reminder_count=reminder_count-CASE WHEN ?='reminder' THEN 1 ELSE 0 END
      WHERE office_id=? AND envelope_id=? AND id=? AND notice_retry_at>clock_timestamp()`)
      .run(row.kind, row.kind, row.kind, row.kind, row.previousReminder, row.kind, row.officeId, row.envelopeId, row.signerId);
  }
  reportDelivery(result, 'signature');
  return true;
}

type DownloadNotice = EnvelopeKey & { id: string; email: string; officeName: string; title: string; tokenHash: string; accessId: string | null };
async function processDownloadNotice(scope?: EnvelopeKey) {
  const row = await database.prepare(`WITH next_notice AS (
    SELECT d.office_id,d.envelope_id,d.id,coalesce(s.email,c.email) AS email,o.name AS office_name,e.title,a.id AS access_id
    FROM sign_download_token d
    JOIN sign_envelope e ON e.office_id=d.office_id AND e.id=d.envelope_id AND e.status='completed'
    JOIN office o ON o.id=d.office_id
    LEFT JOIN sign_signer s ON s.office_id=d.office_id AND s.envelope_id=d.envelope_id AND s.id=d.signer_id
    LEFT JOIN sign_copy_recipient c ON c.office_id=d.office_id AND c.envelope_id=d.envelope_id AND c.id=d.copy_recipient_id
    LEFT JOIN client_portal_access a ON a.office_id=e.office_id AND a.client_id=e.client_id AND a.id=s.portal_access_id
      AND lower(a.email)=s.email AND a.revoked_at IS NULL AND a.accepted_at IS NOT NULL
    WHERE d.notice_claimed_at IS NULL AND d.revoked_at IS NULL AND d.expires_at>clock_timestamp()
      AND (d.notice_retry_at IS NULL OR d.notice_retry_at<=clock_timestamp())
      ${scope ? 'AND d.office_id=? AND d.envelope_id=?' : ''}
    ORDER BY d.expires_at,d.id LIMIT 1 FOR UPDATE OF d SKIP LOCKED
  )
  UPDATE sign_download_token d SET notice_claimed_at=clock_timestamp() FROM next_notice n
  WHERE d.office_id=n.office_id AND d.envelope_id=n.envelope_id AND d.id=n.id
  RETURNING d.office_id AS "officeId",d.envelope_id AS "envelopeId",d.id,d.token_hash AS "tokenHash",
    n.email,n.office_name AS "officeName",n.title,n.access_id AS "accessId"`).get<DownloadNotice>(...(scope ? [scope.officeId, scope.envelopeId] : []));
  if (!row) return false;

  const token = recoverSignLink('download', row, row.id, row.tokenHash);
  // A portal client still with access is also told where the files stay after the links expire.
  const portalUrl = row.accessId ? portalDeepLink(signEmailOrigin(), 'signature-completed', { accessId: row.accessId, itemId: row.envelopeId }) : undefined;
  const result = token ? await sendPersonalEmail({ to: row.email, ...signDownloadEmail(token, row.officeName, row.title, portalUrl) })
    : { state: 'failed', code: 'link_unavailable' } satisfies EmailTransportResult;
  if (result.state === 'retry') {
    await database.prepare(`UPDATE sign_download_token SET notice_claimed_at=NULL,notice_retry_at=clock_timestamp()+interval '1 minute'
      WHERE office_id=? AND envelope_id=? AND id=?`).run(row.officeId, row.envelopeId, row.id);
  }
  reportDelivery(result, 'download');
  return true;
}

async function processPortalCompletionNotice(scope?: EnvelopeKey) {
  const row = await database.prepare(`WITH next_notice AS (
    SELECT e.office_id,e.id FROM sign_envelope e
    JOIN client_portal_access a ON a.office_id=e.office_id AND a.client_id=e.client_id AND a.id=e.portal_access_id
      AND lower(a.email)=e.portal_email AND a.revoked_at IS NULL AND a.accepted_at IS NOT NULL
    WHERE e.status='completed' AND e.portal_completion_notice_at IS NULL
      AND e.completed_at>clock_timestamp()-make_interval(days=>?)
      AND (e.portal_completion_retry_at IS NULL OR e.portal_completion_retry_at<=clock_timestamp())
      -- Envelopes completed since the portal signer got a download link: that e-mail already links to the portal.
      AND NOT EXISTS (SELECT 1 FROM sign_download_token d JOIN sign_signer s ON s.office_id=d.office_id AND s.envelope_id=d.envelope_id
        AND s.id=d.signer_id WHERE d.office_id=e.office_id AND d.envelope_id=e.id AND s.portal_access_id IS NOT NULL)
      ${scope ? 'AND e.office_id=? AND e.id=?' : ''}
    ORDER BY e.completed_at,e.id LIMIT 1 FOR UPDATE OF e SKIP LOCKED
  )
  UPDATE sign_envelope e SET portal_completion_notice_at=clock_timestamp() FROM next_notice n
  WHERE e.office_id=n.office_id AND e.id=n.id
  RETURNING e.office_id AS "officeId",e.id AS "envelopeId",e.client_id AS "clientId",e.portal_access_id AS "accessId",e.portal_email AS email`)
    .get<EnvelopeKey & { clientId: string; accessId: string; email: string }>(SIGN_DOWNLOAD_DAYS, ...(scope ? [scope.officeId, scope.envelopeId] : []));
  if (!row) return false;
  const result = await noticeClient(row.officeId, row.clientId, 'signature-completed', {
    accessId: row.accessId, email: row.email, itemId: row.envelopeId,
  });
  if (result?.state === 'retry') {
    await database.prepare(`UPDATE sign_envelope SET portal_completion_notice_at=NULL,
      portal_completion_retry_at=clock_timestamp()+interval '1 minute' WHERE office_id=? AND id=?`).run(row.officeId, row.envelopeId);
  }
  reportDelivery(result, 'portal-completion');
  return true;
}

// Registra a tentativa antes do transporte. Resposta incerta ou queda do runner
// não causa novo envio, porque o provedor pode já ter aceitado o e-mail.
export async function deliverSignNotices(scope?: EnvelopeKey) {
  if (!personalEmailSettings()) return false;
  const deadline = Date.now() + 15_000;
  const queues = [processSigningNotice, processPortalCompletionNotice, processDownloadNotice];
  const first = scope ? 0 : Math.floor(Date.now() / 60_000) % queues.length;
  let delivered = false;
  for (let round = 0; round < 4; round++) {
    let processed = false;
    for (let i = 0; i < queues.length; i++) {
      if (Date.now() >= deadline) return delivered;
      if (await queues[(first + i) % queues.length](scope)) {
        processed = true;
        delivered = true;
      }
    }
    if (!processed) return delivered;
  }
  return delivered;
}
