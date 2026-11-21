
import { z } from 'zod';

export const signStatus = z.enum(['draft', 'sent', 'in_progress', 'finalizing', 'completed', 'declined', 'voided', 'expired']);
export const signerStatus = z.enum(['pending', 'notified', 'signed', 'declined']);
export const envelopeId = z.string().regex(/^env-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);

export const portalEnvelopeDto = z.object({
  id: envelopeId, title: z.string(), status: signStatus, signerStatus: signerStatus.nullable(),
  sentAt: z.iso.datetime(), expiresAt: z.iso.datetime().nullable(), completedAt: z.iso.datetime().nullable(),
}).transform(envelope => ({ ...envelope, item: `assinatura:${envelope.id}` }));
