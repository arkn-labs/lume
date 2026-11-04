import assert from 'node:assert/strict';
import test from 'node:test';
import { mentionsOutsideText, splitMentions } from '@k5/contracts/chat-mention-text';
import type { ChatMention } from '@k5/contracts/chat-mention-contract';

const contestacao: ChatMention = { kind: 'artifact', id: 'a1', label: 'Contestação cível', href: '/app/documents/a1' };
const ana: ChatMention = { kind: 'client', id: 'c1', label: 'Ana' };
const anaSouza: ChatMention = { kind: 'client', id: 'c2', label: 'Ana Souza' };

test('a mention typed in the text is marked there, once', () => {
  assert.deepEqual(splitMentions('@Contestação cível o que é isso?', [contestacao]), [
    { text: '@Contestação cível', mention: contestacao },
    { text: ' o que é isso?' },
  ]);
  assert.deepEqual(mentionsOutsideText('@Contestação cível o que é isso?', [contestacao]), []);
});

test('the longest label wins, and labels with regex characters match literally', () => {
  const odd: ChatMention = { kind: 'case', id: 'k', label: 'Caso (2026)?' };
  assert.deepEqual(splitMentions('veja @Ana Souza e @Caso (2026)?', [ana, anaSouza, odd]).map(s => s.mention?.id ?? s.text),
    ['veja ', 'c2', ' e ', 'k']);
});

test('a mention the text does not name keeps its chip; text without mentions stays whole', () => {
  assert.deepEqual(mentionsOutsideText('resuma o caso', [contestacao]), [contestacao]);
  assert.deepEqual(splitMentions('resuma o caso', []), [{ text: 'resuma o caso' }]);
});
