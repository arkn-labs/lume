import { unreleasedModules, type NavSlug } from '@/lib/navigation';
import { calendarHref, financeHref, officeHref } from '@/lib/office-routes';

export type TutorialAccess = { whatsappEnabled: boolean; adsEnabled: boolean; platformAdmin: boolean };
export type TutorialStep = { id: string; title: string; description: string; href: string; target: string; module?: NavSlug | 'admin' };

const steps = [
  { id: 'home', title: 'Seu dia começa aqui', description: 'O Início reúne tarefas pendentes, reuniões, casos e clientes. Os atalhos abrem os mesmos cadastros disponíveis no Escritório.', href: '/app/command-center', target: '#main-content h1' },
  { id: 'navigation', title: 'Cada área tem seu lugar', description: 'A barra lateral reúne Novo pedido, Procurar, Drive, Agenda, Mensagens e Escritório. Os módulos em teste ficam em Experimental, e as conversas recentes com a Justisia ficam logo abaixo. A conversa acompanha você. No celular, o botão de menu no alto da tela abre essa mesma barra.', href: '/app/command-center', target: '[data-tutorial~="navigation"]' },
  { id: 'clients', title: 'Comece pelo cliente', description: 'Cadastre o contato em Novo cliente. Ao abrir sua ficha, você encontra os casos e as atividades vinculadas. Revisores podem consultar os dados compartilhados.', href: officeHref('clients'), target: '[aria-label="Visões do escritório"]', module: 'office' },
  { id: 'vault', title: 'Organize casos e documentos', description: 'O Cofre reúne seus casos, pastas e arquivos. Em Novo, crie uma pasta, um caso ou envie arquivos. Dentro do caso, organize pastas e acompanhe o processamento antes de consultar o conteúdo com a Justisia.', href: '/app/vault', target: '#main-content h1', module: 'drive' },
  { id: 'tasks', title: 'Acompanhe o trabalho', description: 'Em Nova atividade, defina a tarefa, o prazo e o responsável. Alterne entre Lista e Kanban. Tarefas concluídas ficam em Arquivadas; você pode reabri-las.', href: calendarHref('tasks'), target: '[aria-label="Visualização das tarefas"]', module: 'calendar' },
  { id: 'calendar', title: 'Planeje os compromissos', description: 'Escolha um dia para ver sua agenda. Reuniões têm início e fim. A agenda do escritório é separada do Google pessoal, que depende de conexão em Integrações.', href: calendarHref('calendar'), target: '[aria-label="Origem da agenda"]', module: 'calendar' },
  { id: 'agent', title: 'Peça ajuda à Justisia', description: 'Escreva seu pedido ou anexe documentos. O contexto da próxima mensagem aparece no campo. Pedidos em andamento mantêm o contexto original mesmo quando você muda de aba. Confira fontes e confirmações na conversa.', href: '/app/command-center', target: '[aria-label="Peça algo à Justisia"]', module: 'agents' },
  { id: 'research', title: 'Pesquise e confira as fontes', description: 'Escolha Marcas ou Jurisprudência e preencha os critérios da pesquisa. Abra os resultados para conferir o conteúdo antes de citar. O Histórico permite retomar suas pesquisas.', href: '/app/research', target: '[aria-label="Modalidades de pesquisa"]', module: 'research' },
  { id: 'fees', title: 'Controle os honorários', description: 'Registre o valor por cliente, organize as parcelas e lance os recebimentos. O saldo acompanha as baixas manuais. Este módulo não emite cobranças bancárias.', href: financeHref('honorarios'), target: '#main-content h1', module: 'finance' },
  { id: 'messages', title: 'Converse e compartilhe', description: 'Mensagens reúne conversas com pessoas e compartilhamentos do Cofre. Confira o destinatário e as permissões antes de enviar. Respostas por e-mail não são importadas para a conversa.', href: '/app/messages', target: '#main-content h1', module: 'messages' },
  { id: 'email', title: 'Acesse seus e-mails', description: 'Após conectar o Google, consulte sua caixa e abra as conversas. As opções inteligentes ajudam a resumir mensagens e preparar respostas. Revise o texto antes do envio.', href: '/app/email', target: '#main-content h1', module: 'email' },
  { id: 'whatsapp', title: 'Atenda pelo WhatsApp', description: 'O piloto usa uma conta WhatsApp Business conectada. A caixa é compartilhada pelo escritório; confira a conversa e o destinatário antes de enviar.', href: '/app/whatsapp', target: '#main-content h1', module: 'whatsapp' },
  { id: 'ads', title: 'Conecte a conta de anúncios', description: 'Anúncios está em BETA. A etapa disponível conecta e valida a conta ChatGPT Ads. A criação e a gestão de campanhas ainda não estão disponíveis.', href: '/app/ads', target: '#main-content h1', module: 'ads' },
  { id: 'integrations', title: 'Conecte os serviços que usa', description: 'Integrações reúne as conexões pessoais, como Google. Cada serviço informa sua disponibilidade e as permissões solicitadas.', href: '/app/integrations', target: '#main-content h1', module: 'integrations' },
  { id: 'associates', title: 'Trabalhe com outros advogados', description: 'Em Associados, convide advogados da plataforma para trabalhar com você e responda aos convites que receber. Depois, escolha quais associados participam de cada caso em Participantes, dentro do Cofre.', href: officeHref('associates'), target: '[aria-label="Visões do escritório"]', module: 'office' },
  { id: 'plan', title: 'Consulte o plano do escritório', description: 'A área Plano mostra a situação da assinatura. Quando os pagamentos estão habilitados, você pode acessar o checkout e consultar os pagamentos.', href: '/app/billing', target: '#main-content h1', module: 'billing' },
  { id: 'admin', title: 'Administre a plataforma', description: 'Esta área é exclusiva da administração da plataforma. Ela reúne clientes, feedback, configurações de IA e execuções. O seu escritório continua separado desse acesso.', href: '/app/admin', target: '#main-content h1', module: 'admin' },
  { id: 'finish', title: 'Continue no seu ritmo', description: 'Abra Tutorial no menu da conta sempre que quiser rever estes passos. Seu progresso fica salvo na sua conta e vale em qualquer aparelho. O menu da conta, no pé da barra lateral (no celular, dentro do menu no alto), reúne perfil, personalização da Justisia, plano, tema, instalação, feedback e saída.', href: '/app/command-center', target: '[data-tutorial~="account"]' },
] as const satisfies readonly TutorialStep[];

/** Every step id, for checking the place the tour saves. */
export const tutorialStepIds = steps.map(step => step.id) as [(typeof steps)[number]['id'], ...(typeof steps)[number]['id'][]];

export function tutorialSteps(access: TutorialAccess): TutorialStep[] {
  return steps.filter((step: TutorialStep) => (step.module === undefined || step.module === 'admin' || !unreleasedModules.has(step.module))
    && (step.module !== 'whatsapp' || access.whatsappEnabled)
    && (step.module !== 'ads' || access.adsEnabled) && (step.module !== 'admin' || access.platformAdmin));
}

export function tutorialStorageKey(userId: string, officeId: string) {
  return `lume:tutorial:v1:${userId}:${officeId}`;
}
