import assert from 'node:assert/strict';
import test from 'node:test';
import { MEMORY_ENTRY_MAX, memoryEntryCount, memoryEntryProblem, memorySections, removeMemoryEntry, replaceMemoryEntry } from '../src/lib/agent-memory-entries';

const memory = `# Memória do Lume
## Como a pessoa prefere trabalhar
- Tom, tamanho e formato das respostas: curtas, sem listas
- Convenções de redação (tratamento, citação, estrutura de peças):
## Atuação
- Papel no escritório e áreas do direito:
- Atua em direito societário.
Prefere ser tratada por Dra. Ana
## Pedidos para lembrar
- Informações que a pessoa pediu explicitamente para lembrar:
`;

test('memory notes: each line that says something is one note, under its heading, and the template prompts are not notes', () => {
  const sections = memorySections(memory);
  assert.deepEqual(sections.map(section => [section.heading, section.entries.map(entry => entry.text)]), [
    ['Como a pessoa prefere trabalhar', ['Tom, tamanho e formato das respostas: curtas, sem listas']],
    ['Atuação', ['Atua em direito societário.', 'Prefere ser tratada por Dra. Ana']],
  ]);
  assert.equal(memoryEntryCount(sections), 3);
  assert.deepEqual(memorySections(''), []);
  assert.deepEqual(memorySections('# Memória do Lume\n## Atuação\n- Papel:\n'), [], 'an untouched template has no notes');
});

test('memory notes: editing rewrites only that line and keeps its bullet', () => {
  const [, atuacao] = memorySections(memory);
  const [bulleted, plain] = atuacao.entries;
  const edited = replaceMemoryEntry(memory, bulleted.id, '  Atua em   direito\ntributário. ')!;
  assert.match(edited, /^- Atua em direito tributário\.$/m);
  assert.equal(edited.split('\n').length, memory.split('\n').length);
  assert.equal(replaceMemoryEntry(memory, plain.id, 'Prefere Dra. Ana')!.includes('\nPrefere Dra. Ana\n'), true, 'a line without a bullet stays without one');
  assert.equal(replaceMemoryEntry(memory, 0, 'Novo título'), null, 'a heading is not a note');
  assert.equal(replaceMemoryEntry(memory, 3, 'Preenchido'), null, 'an empty template prompt is not a note');
  assert.equal(replaceMemoryEntry(memory, 999, 'Fora'), null);
});

test('memory notes: deleting removes that line and the notes after it move up', () => {
  const [, atuacao] = memorySections(memory);
  const next = removeMemoryEntry(memory, atuacao.entries[0].id)!;
  assert.equal(next.includes('direito societário'), false);
  assert.deepEqual(memorySections(next).at(-1)!.entries.map(entry => entry.text), ['Prefere ser tratada por Dra. Ana']);
  assert.equal(removeMemoryEntry(memory, 1), null);
});

test('memory notes: a note must stay a note once written', () => {
  assert.equal(memoryEntryProblem('Prefere respostas curtas.'), null);
  assert.ok(memoryEntryProblem('   '));
  assert.ok(memoryEntryProblem('x'.repeat(MEMORY_ENTRY_MAX + 1)));
  assert.equal(memoryEntryProblem('x'.repeat(MEMORY_ENTRY_MAX)), null);
  assert.ok(memoryEntryProblem('# Virou título'), 'a leading # would turn the line into a heading');
  assert.ok(memoryEntryProblem('Tribunais frequentes:'), 'a trailing colon would hide the note as an empty prompt');
});
