import type { Instruction, InstructionInput, InstructionList, InstructionScope } from '@k5/contracts/agent-instructions';
import { apiJson } from './api';

/** The office's rules and the person's own, with the characters the active ones of a scope may add up to. */
export const getInstructions = () => apiJson<InstructionList>('/api/agent/instructions');

const path = (id: string) => `/api/agent/instructions/${encodeURIComponent(id)}`;

export const createInstruction = async (scope: InstructionScope, input: InstructionInput) =>
  (await apiJson<{ instruction: Instruction }>('/api/agent/instructions', { method: 'POST', body: JSON.stringify({ scope, ...input }) })).instruction;

/** The server refuses the change when the rule changed since `rule.version` was read. */
export const updateInstruction = async (scope: InstructionScope, rule: Instruction, input: InstructionInput) =>
  (await apiJson<{ instruction: Instruction }>(path(rule.id), { method: 'PUT', body: JSON.stringify({ scope, ...input, version: rule.version }) })).instruction;

export async function deleteInstruction(scope: InstructionScope, id: string) {
  await apiJson(`${path(id)}?scope=${scope}`, { method: 'DELETE' });
}
