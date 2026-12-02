import assert from 'node:assert/strict';
import test from 'node:test';
import { buildChatSystemPrompt } from '../src/lib/chat-prompt-layers';
import { clockContext } from '../src/lib/chat-clock';

type Block = { role: 'system'; content: string; providerOptions?: { anthropic?: { cacheControl?: { type: string } } } };

test('3-layer system prompt keeps static global and office prefixes identical across minutes and canvas changes', () => {
  const firstMinute = buildChatSystemPrompt({
    staticGlobal: ['Instruções globais da Justisia', 'Catálogo de skills'],
    officeStable: ['Modo automático', 'Regras do escritório', '<memoria_da_pessoa>\n- Respostas diretas.\n</memoria_da_pessoa>'],
    turnDynamic: [clockContext(new Date('2026-12-02T14:01:00-03:00'), 'America/Sao_Paulo'), 'Contexto visível: "Início".'],
    anthropicCache: true,
  }) as Block[];

  const secondMinute = buildChatSystemPrompt({
    staticGlobal: ['Instruções globais da Justisia', 'Catálogo de skills'],
    officeStable: ['Modo automático', 'Regras do escritório', '<memoria_da_pessoa>\n- Respostas diretas.\n</memoria_da_pessoa>'],
    turnDynamic: [clockContext(new Date('2026-12-02T14:09:00-03:00'), 'America/Sao_Paulo'), 'Contexto visível: "Caso Trabalhista".'],
    anthropicCache: true,
  }) as Block[];

  assert.equal(firstMinute.length, 3);
  assert.equal(secondMinute.length, 3);
  assert.equal(firstMinute[0].content, secondMinute[0].content);
  assert.equal(firstMinute[1].content, secondMinute[1].content);
  assert.notEqual(firstMinute[2].content, secondMinute[2].content);

  // Anthropic cache breakpoints sit on Layer 1 and Layer 2 only, never on the dynamic turn layer.
  assert.deepEqual(firstMinute[0].providerOptions, { anthropic: { cacheControl: { type: 'ephemeral' } } });
  assert.deepEqual(firstMinute[1].providerOptions, { anthropic: { cacheControl: { type: 'ephemeral' } } });
  assert.equal(firstMinute[2].providerOptions, undefined);
});

test('non-Anthropic providers omit Anthropic providerOptions while preserving cache-friendly layer order', () => {
  const blocks = buildChatSystemPrompt({
    staticGlobal: ['Global'],
    officeStable: ['Escritório'],
    turnDynamic: ['Dinâmico'],
    anthropicCache: false,
  }) as Block[];

  assert.deepEqual(
    blocks.map(block => block.content),
    ['Global', 'Escritório', 'Dinâmico'],
  );
  assert.ok(blocks.every(block => block.providerOptions === undefined));
});
