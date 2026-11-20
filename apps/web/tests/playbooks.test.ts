import './server-only-fixture';
import assert from 'node:assert/strict';
import test from 'node:test';
import { PLAYBOOK_TOOL, PLAYBOOKS, playbookAreaHref, playbookAreaOf } from '../src/lib/playbooks/catalog';
import { playbookScreen, splitMarks } from '../src/lib/playbooks/screens';
import { isExtraModule } from '../src/lib/navigation';
import { experimentalModules } from '../src/components/shell/sidebar-items';
import { playbookById, playbookInput, playbooksPrompt, playbookTool } from '../src/lib/playbooks';
import { CHAT_WORKFLOWS, chatWorkflowById } from '../src/lib/chat-workflows';
import { workflowsInText } from '../src/lib/chat-workflows';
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

test('cada playbook tem cartão e página, e nada deles chega ao modelo', async () => {
  const prompt = playbooksPrompt();
  for (const playbook of PLAYBOOKS) {
    const screen = playbookScreen(playbook.id);
    assert.ok(screen, playbook.id);
    assert.ok(playbook.linha && playbook.forma, playbook.id);
    assert.ok(!prompt.includes(playbook.linha), playbook.id);
    const loaded = await playbookTool().execute!({ id: playbook.id }, {} as never) as { content: string };
    assert.ok(!loaded.content.includes(screen.exemplos[0]!), playbook.id);
    assert.ok(!loaded.content.includes(`linha: ${playbook.linha}`), playbook.id);
  }
  assert.equal(playbookScreen('constructor'), undefined);
});

test('a página conta as citações pelas marcas do roteiro', () => {
  assert.deepEqual(playbookScreen('revisao-nda')!.citacoes, { conferidas: 2, conferidasEm: 'out/2026', consolidadas: 0, verificar: 0 });
  for (const playbook of PLAYBOOKS) {
    const { citacoes } = playbookScreen(playbook.id)!;
    const content = playbookById(playbook.id)!.content;
    assert.equal(citacoes.conferidas, content.split('[conferido out/2026]').length - 1, playbook.id);
    assert.equal(citacoes.verificar, content.split('[verificar').length - 1, playbook.id);
    assert.equal(citacoes.consolidadas, content.split('[consolidado]').length - 1, playbook.id);
  }
});

test('o NDA mostra os 13 pontos do roteiro, e as faixas de cor também têm 13', () => {
  const screen = playbookScreen('revisao-nda')!;
  const points = screen.secoes.find(section => section.tipo === 'pontos');
  assert.equal(points?.tipo === 'pontos' && points.itens.length, 13);
  const colors = screen.secoes.find(section => section.tipo === 'cores');
  assert.ok(colors?.tipo === 'cores');
  for (const row of colors.linhas) assert.equal(row.faixa?.length, 13);
  assert.ok(!playbookById('revisao-nda')!.content.includes('conforme playbook'));
});

test('o quadro de verbas tem uma célula por modalidade e mostra as ressalvas do roteiro', () => {
  const matrix = playbookScreen('verbas-rescisorias')!.secoes.find(section => section.tipo === 'matriz');
  assert.ok(matrix?.tipo === 'matriz');
  for (const row of matrix.linhas) assert.equal(row.celulas.length, matrix.colunas.length, row.rotulo);
  assert.ok(matrix.notas?.some(note => note.includes('art. 483')));
  assert.ok(matrix.notas?.some(note => note.includes('art. 479')));
});

test('as marcas de verificação saem do texto e ficam ao lado do que confirmam', () => {
  assert.deepEqual(splitMarks('Valor alto (CC art. 413) [conferido out/2026]'), [{ text: 'Valor alto (CC art. 413)' }, { text: 'conferido out/2026', mark: 'success' }]);
  assert.deepEqual(splitMarks('Lei 6.019/74 [verificar]. Mais texto [consolidado]').map(part => part.mark), [undefined, 'warning', undefined, 'muted']);
  assert.deepEqual(splitMarks('Sem marca'), [{ text: 'Sem marca' }]);
  assert.deepEqual(splitMarks('Vale o art. 33 [conferido out/2026]. Em regra, sim.'), [{ text: 'Vale o art. 33.' }, { text: 'conferido out/2026', mark: 'success' }, { text: ' Em regra, sim.' }]);
});

test('Playbooks vem com o plano: fica fora de Experimental e não é módulo extra', () => {
  assert.equal(isExtraModule('playbooks'), false);
  assert.equal(experimentalModules({ whatsappEnabled: true, adsEnabled: true, locked: [] }).some(item => item.slug === 'playbooks'), false);
});

test('a aba de área aceita só áreas conhecidas', () => {
  assert.equal(playbookAreaOf('contratos'), 'contratos');
  assert.equal(playbookAreaOf('constructor'), null);
  assert.equal(playbookAreaOf(null), null);
  assert.equal(playbookAreaHref('contratos'), '/app/playbooks?view=contratos');
  assert.equal(playbookAreaHref(null), '/app/playbooks');
});
