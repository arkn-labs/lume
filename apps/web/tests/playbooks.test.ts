import './server-only-fixture';
import assert from 'node:assert/strict';
import test from 'node:test';
import { PLAYBOOK_TOOL, PLAYBOOKS } from '../src/lib/playbooks/catalog';
import { playbookById, playbookInput, playbooksPrompt, playbookTool } from '../src/lib/playbooks';
import { CHAT_WORKFLOWS, chatWorkflowById } from '../src/lib/chat-workflows';
import { workflowsInText } from '../src/lib/composer-trigger';
import { moduleToolSelection } from '../src/lib/agent-tools/selection';
import { toolStatus } from '@k5/contracts/chat-status';

test('cada playbook do catálogo tem texto e nenhum id se repete entre os fluxos', () => {
  assert.ok(PLAYBOOKS.length >= 13);
  for (const playbook of PLAYBOOKS) {
    const full = playbookById(playbook.id);
    assert.ok(full?.content.length, playbook.id);
    assert.equal(full.label, playbook.label);
  }
  const ids = CHAT_WORKFLOWS.map((workflow) => workflow.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('$id no composer pede o playbook pela ferramenta, sem colar o texto no pedido', () => {
  const workflow = chatWorkflowById('revisao-contrato');
  assert.ok(workflow);
  assert.match(workflow.instruction, new RegExp(PLAYBOOK_TOOL));
  assert.ok(!workflow.instruction.includes('Código Civil'));
  assert.deepEqual(workflowsInText('analise $revisao-contrato agora').map((item) => item.id), ['revisao-contrato']);
  assert.deepEqual(workflowsInText('analise $revisao-contrato-operador').map((item) => item.id), ['revisao-contrato-operador']);
  assert.deepEqual(workflowsInText('$revisao do contrato').map((item) => item.id), ['revisao']);
});

test('a ferramenta devolve o roteiro completo e recusa id fora do catálogo', async () => {
  const tool = playbookTool();
  const loaded = await tool.execute!({ id: 'incidente-seguranca' }, {} as never) as { content: string; area: string };
  assert.equal(loaded.content, playbookById('incidente-seguranca')!.content);
  assert.equal(loaded.area, 'Privacidade (LGPD)');
  assert.equal(playbookInput.safeParse({ id: 'inexistente' }).success, false);
});

test('o prompt traz o catálogo e as regras comuns, não o texto dos playbooks', () => {
  const prompt = playbooksPrompt();
  for (const playbook of PLAYBOOKS) assert.ok(prompt.includes(`- ${playbook.id}:`), playbook.id);
  assert.match(prompt, /\[conferido out\/2026\]/);
  assert.match(prompt, /revisão de advogado/);
  assert.match(prompt, /k5_artifacts_draft/);
  assert.match(prompt, /k5_artifacts_page/);
  assert.ok(!prompt.includes('Apresente o resultado em markdown'));
  assert.ok(prompt.length < 6_000);
  assert.ok(!prompt.includes(playbookById('revisao-contrato')!.content.slice(0, 200)));
});

test('fluxos com entregável criam artefato e respostas curtas ficam no chat', () => {
  for (const id of ['cronologia', 'minuta', 'parecer']) assert.match(chatWorkflowById(id)!.instruction, /k5_artifacts_draft/);
  for (const id of ['resumo', 'pesquisa', 'revisao', 'prazos', 'email']) assert.ok(!chatWorkflowById(id)!.instruction.includes('k5_artifacts_'));
});

test('a ferramenta de playbooks fica disponível antes de qualquer módulo ser escolhido', () => {
  const selection = moduleToolSelection(new Set([PLAYBOOK_TOOL]));
  assert.ok(selection.activeFor([]).includes(PLAYBOOK_TOOL));
  assert.ok(!moduleToolSelection(new Set()).activeFor([]).includes(PLAYBOOK_TOOL));
  assert.equal(toolStatus(PLAYBOOK_TOOL, 'read'), 'Abrindo o playbook…');
});
