import { z } from 'zod';
const id = z.string().uuid();
// CRM client ids are UUIDs, or a sha256 hex when created with an idempotencyKey (lib/capabilities/agenda.ts).
export const clientId = z.string().min(1).max(64);
/** The largest file the portal keeps, published by the office or sent by the client. */
export const PORTAL_FILE_MAX_BYTES = 20_000_000;
export const portalFileDto = z.object({ id, name: z.string(), kind: z.enum(['published','upload','proof']), mimeType: z.string(), byteSize: z.number().int(),
  createdAt: z.iso.datetime({ offset: true }), installmentId: z.string().nullable(), taskId: z.string().nullable().default(null), createdByName: z.string(), url: z.string() });
export const portalAccessDto = z.object({ id, email: z.email(), state: z.enum(['invited','active','expired','revoked']), version: z.number().int(),
  expiresAt: z.iso.datetime({ offset: true }).nullable(), acceptedAt: z.iso.datetime({ offset: true }).nullable(),
  lastAccessAt: z.iso.datetime({ offset: true }).nullable().default(null), inviteSentAt: z.iso.datetime({ offset: true }).nullable().default(null),
  inviteDelivery: z.enum(['sent','failed','not_configured']).nullable().default(null) });
export const portalChargeDto = z.object({ id: z.string(), title: z.string(), number: z.number().int(), dueOn: z.iso.date(), pendingCents: z.number().int(),
  status: z.enum(['pending','partial','received','cancelled']), message: z.string(), pdfUrl: z.string().nullable(), boletoUrl: z.string().nullable() });
export const portalViewDto = z.object({ accessId: id, officeName: z.string(), clientName: z.string(), files: z.array(portalFileDto), charges: z.array(portalChargeDto) });
export const portalChoicesDto = z.object({ accesses: z.array(z.object({ id, officeName: z.string(), clientName: z.string() })) });
export const portalManageDto = z.object({ access: portalAccessDto.nullable(), files: z.array(portalFileDto), artifacts: z.array(z.object({ id: z.string(), title: z.string(), version: z.number().int() })) });
export const invitePortalInput = z.object({ clientId, email: z.string().trim().toLowerCase().max(254).pipe(z.email()), version: z.number().int().nonnegative() });
export const revokePortalInput = z.object({ clientId, version: z.number().int().positive() });
export const resendPortalInput = revokePortalInput;
export const publishChargeInput = z.object({ clientId, installmentId: z.string().min(1).max(64), version: z.number().int().positive() });
export const publishVaultInput = z.object({ clientId, documentId: z.string().min(1).max(64), idempotencyKey: id });
export const publishArtifactInput = z.object({ clientId, artifactId: z.string().min(1).max(64), version: z.number().int().positive(), idempotencyKey: id });
export type PortalInvitationDelivery = 'sent' | 'failed' | 'not_configured';
export type PortalView = z.output<typeof portalViewDto>;
export type PortalManage = z.output<typeof portalManageDto>;

/** The access's situation as the office reads it. */
export const portalAccessStateWords = { invited: 'Convidado, aguardando o primeiro acesso', active: 'Ativo', expired: 'Convite expirado', revoked: 'Desativado' } as const;
/** An invitation or a renewal answers with the portal, the link's path and whether the e-mail went. */
export const portalInvitationDto = portalManageDto.extend({ invitationPath: z.string(), delivery: z.enum(['sent', 'failed', 'not_configured']) });
export const portalDeliveryNotice = {
  sent: (email: string) => `Convite enviado para ${email}. O cliente escolhe a própria senha pelo link, que vale por 7 dias.`,
  failed: () => 'Não foi possível enviar o e-mail. Copie o link e envie ao cliente pelo seu canal habitual.',
  not_configured: () => 'O envio de e-mail não está configurado neste ambiente. Copie o link e envie ao cliente pelo seu canal habitual.',
} as const satisfies Record<PortalInvitationDelivery, (email: string) => string>;
export type PortalAccess = z.output<typeof portalAccessDto>;
export type PortalInvitation = z.output<typeof portalInvitationDto>;
/** Where a file of the portal came from, as the office's list says it. */
export function portalFileOrigin(file: Pick<PortalFile, 'kind' | 'taskId'>) {
  if (file.kind === 'published') return 'Publicado pelo escritório';
  if (file.kind === 'proof') return 'Comprovante para conferência';
  return file.taskId ? 'Anexo de uma pendência' : 'Enviado pelo cliente';
}
export type PortalFile = z.output<typeof portalFileDto>;
