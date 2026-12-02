import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { capabilities, capabilityNames, type CapabilityName } from '@/lib/capabilities/contracts';
import { PLAYBOOK_TOOL } from '@/lib/playbooks/catalog';
import { SKILL_TOOL } from '@/lib/skills/catalog';

const LEGISLATION_TOOL = 'k5_legislation_lookup';
const LEGISLATION_READ_TOOL = 'k5_legislation_read';

export const SELECT_MODULES = 'k5_tools_select_modules';
const modules = z.enum(['case_tasks', 'case_pages', 'vault', 'knowledge', 'runs', 'artifacts', 'conversations', 'memory', 'citations', 'ui', 'judicial', 'agenda', 'research', 'google', 'whatsapp', 'honorarios', 'finance', 'calc', 'collaboration', 'messages', 'notifications', 'agent_settings', 'help', 'portal']);
export const selectModulesInput = z.object({ modules: z.array(modules).min(1) });
const entrypoints = [
  'k5_ui_open_resource', 'k5_ui_plan', 'k5_case_tasks_list', 'k5_case_pages_list', 'k5_help_search', 'k5_honorarios_list', 'k5_finance_overview', 'k5_crm_list_clients', 'k5_agenda_list_activities', 'k5_vault_list_cases',
  'k5_vault_list_documents', 'k5_artifacts_list', 'k5_runs_list', 'k5_knowledge_search', 'k5_conversations_list',
  'k5_collaboration_get', 'k5_messages_list', 'k5_gmail_list_threads', 'k5_whatsapp_list_threads',
  'k5_notifications_list', 'k5_agent_settings_get', 'k5_research_list_web_searches', 'k5_research_start_trademark_search', 'k5_research_analyze_trademark_logo', 'k5_calendar_list_events',
  'k5_portal_get', 'k5_memory_get', 'k5_memory_clear',
] satisfies CapabilityName[];

export type ModuleToolSelection = ReturnType<typeof moduleToolSelection>;

/** Keep every authorized module reachable without sending 150 schemas to each model step. */
export function moduleToolSelection(available: ReadonlySet<string>, alwaysActive: readonly string[] = ['k5_memory_upsert', 'k5_memory_delete']) {
  let selected: string[] = [];
  const published = capabilityNames.filter(name => available.has(name));
  const availableModules = [...new Set(published.map(name => capabilities[name].module))];
  /** The tools offered with these modules selected; with none, the entrypoints every step starts from. */
  const activeFor = (chosen: readonly string[]) => [...new Set([
    ...entrypoints.filter(name => available.has(name)),
    ...published.filter(name => chosen.some(module => module === capabilities[name].module)),
    SELECT_MODULES, ...alwaysActive, ...(available.has('web_search') ? ['web_search'] : []),
    ...[PLAYBOOK_TOOL, SKILL_TOOL, LEGISLATION_TOOL, LEGISLATION_READ_TOOL].filter(name => available.has(name)),
  ])];
  return {
    activeTools: () => activeFor(selected),
    activeFor,
    tool: createTool({
      id: SELECT_MODULES,
      description: `Disponibiliza ferramentas completas de módulos para os próximos passos. Módulos autorizados neste turno: ${availableModules.join(', ')}. artifacts = minutas, cronologias e documentos pessoais da Justisia, incluindo busca, versões, exclusão e exportação; vault = casos, pastas, arquivos e cópias no Cofre; portal = acesso de clientes, convites, publicação e retirada de documentos e cobranças; case_tasks = tarefas compartilhadas do caso e responsáveis; case_pages = páginas compartilhadas, publicação, versões e exportação; honorarios = propostas, precificação, parcelas e recebimentos; finance = contas bancárias, fluxo de caixa, DRE gerencial, despesas, custas reembolsáveis de casos e transferências; calc = cálculos jurídicos, consumidor e tributário federal, com memória e versões; agenda = clientes, tarefas, reuniões e delegação à Justisia; collaboration = associados, participantes, convites e histórico do caso; notifications = notificações, leitura, limpeza e preferências; messages = mensagens pessoais; agent_settings = regras e conhecimento da Justisia; google = e-mail, calendário, Drive e Docs já conectados. Pode trocar os módulos depois. Antes de declarar uma ferramenta ausente, selecione o módulo pertinente e confira suas operações. Não executa ações nem concede permissões.`,
      inputSchema: selectModulesInput,
      outputSchema: z.object({ tools: z.array(z.object({ name: z.string(), description: z.string() })) }),
      execute: async ({ modules: requested }) => {
        selected = [...new Set(requested)];
        return { tools: published.filter(name => selected.some(module => module === capabilities[name].module)).map(name => ({ name, description: capabilities[name].description })) };
      },
    }),
  };
}
