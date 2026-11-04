import { tokenOccurrences } from '@k5/contracts/composer-trigger';
import { PLAYBOOK_TOOL, PLAYBOOKS } from './playbooks/catalog';

export type ChatWorkflow = {
  id: string;
  label: string;
  description: string;
  instruction: string;
};

const BASE_WORKFLOWS: ChatWorkflow[] = [
  {
    id: 'resumo',
    label: 'Resumo do caso',
    description: 'Resumo objetivo do caso em contexto',
    instruction:
      'Produza um resumo objetivo do caso em contexto, com as partes, o pedido, os fatos principais e a situação atual. Use apenas o caso e as fontes consultadas nesta conversa, citando cada fonte ao mencionar um fato. Termine indicando o que ainda falta saber para o próximo passo.',
  },
  {
    id: 'cronologia',
    label: 'Cronologia dos fatos',
    description: 'Linha do tempo dos fatos do caso',
    instruction:
      'Crie com k5_artifacts_draft uma cronologia dos fatos do caso em contexto, em ordem de data, com um item curto por fato e a fonte de cada um. Use o caso e as fontes consultadas nesta conversa e cite-os; quando uma data for incerta ou vier de alegação, diga isso no próprio item.',
  },
  {
    id: 'minuta',
    label: 'Minuta de peça',
    description: 'Rascunho de petição ou manifestação',
    instruction:
      'Crie com k5_artifacts_draft uma minuta de peça adequada ao caso em contexto, com endereçamento, qualificação das partes, fatos, fundamentos e pedidos, pronta para revisão. Use o caso e as fontes consultadas nesta conversa, cite a base legal e sinalize com colchetes os dados que faltam ou precisam de confirmação.',
  },
  {
    id: 'pesquisa',
    label: 'Pesquisa de jurisprudência',
    description: 'Julgados e fundamentos sobre o tema',
    instruction:
      'Pesquise jurisprudência e fundamentos sobre o tema do pedido, priorizando tribunais superiores e o tribunal do caso em contexto. Apresente cada julgado com tribunal, número, data e um resumo curto da tese, citando as fontes encontradas. Distinga o que foi localizado do que não pôde ser confirmado.',
  },
  {
    id: 'revisao',
    label: 'Revisão de contrato/documento',
    description: 'Riscos e pontos de atenção do documento',
    instruction:
      'Revise o contrato ou documento indicado, apontando riscos, cláusulas faltantes, ambiguidades e pontos que merecem negociação. Organize por gravidade, citando o trecho de cada apontamento. Não reescreva o documento inteiro salvo se for pedido; sugira a redação apenas nos pontos críticos.',
  },
  {
    id: 'prazos',
    label: 'Prazos e próximos passos',
    description: 'Prazos abertos e o que fazer a seguir',
    instruction:
      'Liste os prazos abertos e os próximos passos do caso em contexto, com a data de cada prazo, o que precisa ser feito e quem deve fazer. Use a agenda, as tarefas e as fontes consultadas nesta conversa, citando a origem de cada prazo. Destaque primeiro o prazo mais próximo ou vencido.',
  },
  {
    id: 'email',
    label: 'E-mail ao cliente',
    description: 'E-mail claro sobre o andamento do caso',
    instruction:
      'Redija um e-mail ao cliente sobre o andamento do caso em contexto, em linguagem clara e sem juridiquês, explicando onde o caso está, o que foi feito e o que acontece a seguir. Use apenas fatos do caso e das fontes consultadas nesta conversa. Mantenha o texto curto e termine indicando se o cliente precisa fazer algo.',
  },
  {
    id: 'parecer',
    label: 'Parecer jurídico',
    description: 'Análise fundamentada de uma questão',
    instruction:
      'Crie com k5_artifacts_draft um parecer jurídico sobre a questão posta, com a pergunta, os fatos relevantes, a análise fundamentada e uma conclusão objetiva com o grau de risco. Use o caso e as fontes consultadas nesta conversa, citando leis e julgados mencionados. Separe o que é entendimento consolidado do que é controvertido.',
  },
];

/** Each legal playbook is also a $ workflow; its text reaches the model through k5_playbooks_load. */
const PLAYBOOK_WORKFLOWS: ChatWorkflow[] = PLAYBOOKS.map((playbook) => ({
  id: playbook.id,
  label: playbook.label,
  description: playbook.description,
  instruction: `Siga o playbook ${playbook.id}: chame ${PLAYBOOK_TOOL} com esse id antes de começar e siga o roteiro carregado.`,
}));

export const CHAT_WORKFLOWS: ChatWorkflow[] = [...BASE_WORKFLOWS, ...PLAYBOOK_WORKFLOWS];

export function chatWorkflowById(id: string): ChatWorkflow | undefined {
  return CHAT_WORKFLOWS.find((workflow) => workflow.id === id);
}

export function workflowsInText(text: string): ChatWorkflow[] {
  return CHAT_WORKFLOWS.filter((workflow) => tokenOccurrences(text, `$${workflow.id}`).length > 0);
}
