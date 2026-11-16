/**
 * The Lume's writing rules (Perfil → Personalizar Lume → Regras de escrita), as the web and the native app show and
 * edit them. The server keeps them per office and per person; these helpers know nothing about the database.
 */

export type InstructionScope = 'office' | 'personal';
export type InstructionTarget = 'chat' | 'documents';
export type AppliesTo = 'all' | InstructionTarget;
export type Instruction = { id: string; title: string; content: string; appliesTo: AppliesTo; enabled: boolean; version: number; updatedAt: string };
export type InstructionInput = { title: string; content: string; appliesTo: AppliesTo; enabled: boolean };
/** What GET /api/agent/instructions answers. */
export type InstructionList = { office: Instruction[]; personal: Instruction[]; budget: number };

/** The characters every active rule of one scope may add up to. */
export const INSTRUCTION_BUDGET = 8000;
export const MAX_INSTRUCTIONS = 20;
export const INSTRUCTION_TITLE_MAX = 120;
export const INSTRUCTION_CONTENT_MAX = 2000;

export const APPLIES_TO_LABEL: Record<AppliesTo, string> = { all: 'Conversas e documentos', chat: 'Só conversas', documents: 'Só documentos' };

/** The characters the active rules take; a disabled rule takes none. */
export const activeInstructionChars = (rules: ReadonlyArray<Pick<Instruction, 'content' | 'enabled'>>) =>
  rules.reduce((sum, rule) => sum + (rule.enabled ? rule.content.trim().length : 0), 0);

export const instructionBudgetMessage = (budget = INSTRUCTION_BUDGET) =>
  `As regras ativas passam de ${budget.toLocaleString('pt-BR')} caracteres. Encurte ou desative alguma.`;

/** The warning when `input` joins the other rules of its scope past the budget; empty when it fits. */
export function instructionBudgetProblem(others: ReadonlyArray<Pick<Instruction, 'content' | 'enabled'>>, input: Pick<Instruction, 'content' | 'enabled'>, budget = INSTRUCTION_BUDGET) {
  return activeInstructionChars([...others, input]) > budget ? instructionBudgetMessage(budget) : '';
}
