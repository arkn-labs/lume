
import 'server-only';
import { database } from '@/lib/database';
import type { PortalAccess } from '@/lib/client-portal/service';
import { portalEnvelopeDto } from './portal-contract';

export async function listPortalSignEnvelopes(access: PortalAccess) {
  const rows = await database.prepare(`SELECT e.id,e.title,e.status,s.status AS "signerStatus",
    e.sent_at AS "sentAt",e.expires_at AS "expiresAt",e.completed_at AS "completedAt"
    FROM sign_envelope e LEFT JOIN sign_signer s ON s.office_id=e.office_id AND s.envelope_id=e.id AND s.portal_access_id=e.portal_access_id
    WHERE e.office_id=? AND e.client_id=? AND e.portal_access_id=? AND e.portal_email=lower(?)
      AND e.sent_at IS NOT NULL AND e.deleted_at IS NULL ORDER BY e.sent_at DESC,e.id DESC LIMIT 100`)
    .all(access.office_id, access.client_id, access.id, access.email);
  return portalEnvelopeDto.array().parse(rows);
}
