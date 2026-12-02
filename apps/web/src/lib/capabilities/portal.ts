import { z } from 'zod';
import type { Capability } from './contracts';
import {
  clientId, invitePortalInput, revokePortalInput, publishChargeInput, publishArtifactInput, portalManageDto,
} from '@/lib/client-portal/contracts';

const confirmation = { approvalId: z.uuid().optional(), idempotencyKey: z.uuid() };

export const portalCapabilities = {
  k5_portal_get: { module: 'portal', effect: 'read', untrustedResult: true,
    description: 'Consulta o acesso do cliente ao portal, arquivos publicados/recebidos e documentos pessoais elegíveis para publicação. Retorna access.version; quando access é null, use version=0 para criar o convite.',
    input: z.object({ clientId }), output: portalManageDto },
  k5_portal_invite: { module: 'portal', effect: 'write',
    description: 'Cria ou renova o convite do Portal do cliente para um e-mail exato. Consulte k5_portal_get e informe access.version, ou zero sem acesso. Envia o convite por e-mail quando o envio está configurado (delivery informa o resultado) e devolve o link do convite. O cliente define a própria senha pelo link.',
    input: invitePortalInput.extend(confirmation), output: portalManageDto.extend({ invitationPath: z.string(), delivery: z.enum(['sent', 'failed', 'not_configured']).optional() }) },
  k5_portal_revoke: { module: 'portal', effect: 'write',
    description: 'Revoga o acesso do cliente ao portal. Exige a versão consultada.',
    input: revokePortalInput.extend(confirmation), output: portalManageDto },
  k5_portal_publish_artifact: { module: 'portal', effect: 'write',
    description: 'Publica uma versão autorizada de um documento pessoal da Justisia como PDF no Portal do cliente. Informe a versão atual, o cliente e o documento. Preserva o original.',
    input: publishArtifactInput.extend(confirmation), output: z.object({ id: z.string() }) },
  k5_portal_publish_attachment: { module: 'portal', effect: 'write', publish: ['agent'],
    description: 'Publica uma cópia de um PDF anexado nesta conversa no Portal do cliente. Use attachmentId do manifesto de anexos, nunca caminho local ou URL. O original do chat é preservado.',
    input: z.object({ clientId, attachmentId: z.uuid(), ...confirmation }), output: z.object({ id: z.string() }) },
  k5_portal_publish_charge: { module: 'portal', effect: 'write',
    description: 'Publica uma cobrança já preparada no Portal do cliente. Consulte k5_honorarios_charge_get para obter installmentId e version. Não cria cobrança bancária.',
    input: publishChargeInput.extend(confirmation), output: z.object({ published: z.boolean() }) },
  k5_portal_withdraw_charge: { module: 'portal', effect: 'write',
    description: 'Retira a publicação de uma cobrança do Portal do cliente, preservando honorários e recebimentos. Exige a versão atual da cobrança.',
    input: publishChargeInput.extend(confirmation), output: z.object({ published: z.boolean() }) },
  k5_portal_remove_file: { module: 'portal', effect: 'write',
    description: 'Remove o acesso a um arquivo do Portal do cliente. Consulte k5_portal_get para identificar fileId.',
    input: z.object({ clientId, fileId: z.uuid(), ...confirmation }), output: z.object({ removed: z.boolean() }) },
} as const satisfies Record<string, Capability>;
