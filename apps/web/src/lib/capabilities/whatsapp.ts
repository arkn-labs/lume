import type { Capability } from './contracts';
import { historyInput, historyPageDto, listInput, sendInput, sendReceiptDto, threadPageDto } from '@/lib/whatsapp/domain';

export const whatsappCapabilities = {
  k5_whatsapp_list_threads: { untrustedResult: true,
    module: 'whatsapp', effect: 'read',
    description: 'Lista conversas individuais do WhatsApp Business conectado ao escritório. A cobertura pode ser parcial.',
    input: listInput, output: threadPageDto,
  },
  k5_whatsapp_read_thread: { untrustedResult: true,
    module: 'whatsapp', effect: 'read',
    description: 'Lê mensagens de uma conversa WhatsApp do escritório para consultar, resumir ou preparar uma resposta. Não envia mensagem.',
    input: historyInput, output: historyPageDto,
  },
  k5_whatsapp_send: {
    module: 'whatsapp', effect: 'write',
    description: 'Envia o texto e, opcionalmente, um arquivo já anexado a uma conversa WhatsApp existente, dentro da janela de atendimento. Use uma UUID para idempotencyKey por intenção de envio. Não repita uma operação com resultado incerto.',
    input: sendInput, output: sendReceiptDto,
  },
} as const satisfies Record<string, Capability>;
