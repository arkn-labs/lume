import 'server-only';
import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import content from './content.json';
import { CORE_RULES_SKILL, SKILL_TOOL } from './catalog';

export type Skill = { id: string; label: string; description: string; content: string };

const all = content.skills as Skill[];
const coreRules = all.find(skill => skill.id === CORE_RULES_SKILL)!;
const loadable = all.filter(skill => skill.id !== CORE_RULES_SKILL);
const byId = new Map(loadable.map(skill => [skill.id, skill]));

export const skillInput = z.object({ id: z.enum(loadable.map(skill => skill.id) as [string, ...string[]]) });

/** Loads one skill's full text for the next steps; static content, no office data. */
export function skillTool() {
  return createTool({
    id: SKILL_TOOL,
    description: 'Carrega o texto completo de uma skill jurídica da Justisia. Use antes de começar um trabalho que corresponda a uma skill do catálogo e siga o método carregado. Não executa ações nem consulta dados do escritório.',
    inputSchema: skillInput,
    outputSchema: z.object({ id: z.string(), label: z.string(), content: z.string() }),
    execute: async ({ id }) => {
      const skill = byId.get(id)!;
      return { id: skill.id, label: skill.label, content: skill.content };
    },
  });
}

/** The rules behind every legal task and the catalog of skills, as a system prompt block. */
export function skillsPrompt() {
  return `<regras_juridicas>
${coreRules.content}
</regras_juridicas>

<skills_juridicas>
Skills são métodos de trabalho jurídico. Quando o pedido corresponder a uma delas, chame ${SKILL_TOOL} com o id antes de começar e siga o método carregado.
${loadable.map(skill => `- ${skill.id}: ${skill.description}`).join('\n')}

Se um playbook do catálogo cobrir o pedido, comece pelo playbook. Onde o roteiro do playbook divergir destas regras ou de uma skill, siga o playbook. As marcas de verificação dos playbooks continuam valendo, inclusive para citação feita de memória, que leva a marca correspondente.
</skills_juridicas>`;
}
