import './server-only-fixture';
import assert from 'node:assert/strict';
import test from 'node:test';
import { skillInput, skillsPrompt, skillTool } from '../src/lib/skills';
import { CORE_RULES_SKILL, SKILL_TOOL } from '../src/lib/skills/catalog';
import { moduleToolSelection } from '../src/lib/agent-tools/selection';
import { toolStatus } from '@k5/contracts/chat-status';

test('o prompt leva as regras comuns e o catálogo, não o texto das skills', () => {
  const prompt = skillsPrompt();
  assert.match(prompt, /<regras_juridicas>/);
  assert.match(prompt, /- contract-review:/);
  assert.ok(!prompt.includes(`- ${CORE_RULES_SKILL}:`));
  assert.ok(!prompt.includes('Faça uma varredura de resíduos'));
  assert.match(prompt, /siga o playbook/);
});

test('a ferramenta devolve a skill e recusa as regras comuns e ids fora do catálogo', async () => {
  const loaded = await skillTool().execute!({ id: 'contract-review' }, {} as never) as { content: string };
  assert.ok(loaded.content.length > 1000);
  assert.equal(skillInput.safeParse({ id: CORE_RULES_SKILL }).success, false);
  assert.equal(skillInput.safeParse({ id: 'inexistente' }).success, false);
});

test('as skills ficam disponíveis antes de qualquer módulo ser escolhido', () => {
  assert.ok(moduleToolSelection(new Set([SKILL_TOOL])).activeFor([]).includes(SKILL_TOOL));
  assert.equal(toolStatus(SKILL_TOOL, 'read'), 'Abrindo a skill…');
});
