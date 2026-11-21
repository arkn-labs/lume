
import 'server-only';
import { aclReadTransaction } from '@/lib/acl-transaction';
import { requireClientPortalAccess, type ClientContext, type PortalAccess } from '@/lib/client-portal/service';
import type { Transaction } from '@/lib/database';
import { envelopeId as envelopeIdSchema } from './contracts';
import { readSignEnvelopeFile } from './downloads';
import { legalBr } from './engine/legal-br';
import { missingEnvelope, readEnvelope, readFields, readSigners } from './records';
import { recordSignerAction, signerMayAct } from './signing';

async function readPortalEnvelope(tx: Transaction, access: PortalAccess, envelopeId: string) {
  const key = { officeId: access.office_id, envelopeId };
  const row = await readEnvelope(tx, key);
  // An invitation can change the email without changing the access id.
  if (row.client_id !== access.client_id || row.portal_access_id !== access.id
    || row.portal_email !== access.email.toLowerCase() || !row.sent_at) throw missingEnvelope();
  return { key, row };
}

export async function getPortalSignEnvelope(context: ClientContext, accessId: string, rawId: string) {
  const envelopeId = envelopeIdSchema.parse(rawId);
  return aclReadTransaction(async tx => {
    const access = await requireClientPortalAccess(context, accessId, tx, true);
    const { key, row } = await readPortalEnvelope(tx, access, envelopeId);
    const signers = await readSigners(tx, key);
    const signer = signers.find(signer => signer.portal_access_id === access.id && signer.email === access.email.toLowerCase());
    const fields = signer ? (await readFields(tx, key)).filter(field => field.signer_id === signer.id).map(field => ({
      id: field.id, type: field.type, page: field.page, x: field.x, y: field.y, width: field.width, height: field.height,
      required: field.required, value: field.value, checked: field.checked, inputMethod: field.input_method,
    })) : [];
    return {
      id: row.id, title: row.title, status: row.status, expiresAt: row.expires_at, completedAt: row.completed_at,
      source: { filename: row.source_pdf_filename, sha256: row.source_pdf_sha256, pages: row.source_pdf_pages },
      signer: signer ? { name: signer.name, status: signer.status, signedAt: signer.signed_at } : null,
      canSign: Boolean(signer && signerMayAct(row, signer, signers, new Date().toISOString())), consent: legalBr.consent, fields,
    };
  });
}

export async function actOnPortalSignEnvelope(context: ClientContext, accessId: string, rawId: string, raw: unknown) {
  const envelopeId = envelopeIdSchema.parse(rawId);
  return recordSignerAction(async tx => {
    const access = await requireClientPortalAccess(context, accessId, tx, true);
    const { key } = await readPortalEnvelope(tx, access, envelopeId);
    const signer = await tx.prepare(`SELECT id FROM sign_signer WHERE office_id=? AND envelope_id=? AND portal_access_id=? AND email=lower(?)`)
      .get<{ id: string }>(access.office_id, envelopeId, access.id, access.email);
    if (!signer) throw missingEnvelope();
    return { ...key, signerId: signer.id, method: 'account', userId: context.userId, sessionId: context.sessionId, clientName: access.client_name };
  }, raw);
}

export async function downloadPortalSignEnvelope(context: ClientContext, accessId: string, rawId: string,
  kind: 'source' | 'signed' | 'recipient-certificate') {
  const envelopeId = envelopeIdSchema.parse(rawId);
  return aclReadTransaction(async tx => {
    const access = await requireClientPortalAccess(context, accessId, tx, true);
    const { row } = await readPortalEnvelope(tx, access, envelopeId);
    if (kind !== 'source' && kind !== 'signed' && kind !== 'recipient-certificate') throw missingEnvelope();
    return readSignEnvelopeFile(tx, row, kind);
  });
}
