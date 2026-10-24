/**
 * One sentence per module, shown as the hint of its tab and of its row in the launcher. Keys are the
 * module ids of `module-tabs.ts` (the navigation slug, or `inicio`). A module without a sentence
 * simply has no hint.
 */
const moduleHints: Readonly<Record<string, string>> = {
  inicio: 'O resumo do seu dia: o que vence, as reuniões e os casos recentes.',
  vault: 'Seus casos e a Biblioteca do escritório, com pastas, documentos e participantes.',
  calendar: 'Agenda e Tarefas do escritório: reuniões, prazos e o que está pendente.',
  office: 'Clientes, Associados (com os convites) e Atividade, o registro do que acontece no escritório.',
  email: 'Sua caixa do Gmail, conectada em Integrações.',
  messages: 'Conversas com pessoas e documentos compartilhados do Cofre. O chat com o Lume fica no painel.',
  whatsapp: 'A caixa do WhatsApp Business, compartilhada por todo o escritório.',
  honorarios: 'Honorários e parcelas de cada cliente, com os recebimentos lançados.',
  calc: 'Memórias de cálculo jurídico, como correção de valores e rescisão, com as premissas que você informa.',
  publications: 'Publicações do Diário de Justiça Eletrônico Nacional e os processos ligados aos casos.',
  'petition-models': 'Bases para adaptar e os seus próprios modelos de petição, que são pessoais.',
  'dataset-review': 'Revisão dos exemplos que medem a qualidade das respostas do Lume.',
  ads: 'Conexão da conta de anúncios do ChatGPT Ads. Ainda não cria campanhas.',
};

export function moduleHint(moduleId: string): string | undefined {
  return moduleHints[moduleId];
}
