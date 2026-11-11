import test from 'node:test';
import assert from 'node:assert/strict';
import { selectAttachableFiles } from '../src/lib/chat-attachment-selection';

const file = (name: string, type: string, bytes: number) => new File([new Uint8Array(bytes)], name, { type });

test('keeps up to six attachments per message, counting the ones already staged', () => {
  const picked = [file('a.pdf', 'application/pdf', 10), file('b.pdf', 'application/pdf', 10), file('c.pdf', 'application/pdf', 10)];
  const { accepted, problems } = selectAttachableFiles(picked, 4);
  assert.deepEqual(accepted.map(item => item.name), ['a.pdf', 'b.pdf']);
  assert.match(problems.join(' '), /Anexe até seis arquivos por mensagem; 1 ficaram de fora\./);
});

test('refuses oversized images and documents by their own limits, naming each one', () => {
  const image = file('foto.png', 'image/png', 11 * 1024 * 1024);
  const document = file('autos.pdf', 'application/pdf', 26 * 1024 * 1024);
  const fine = file('nota.txt', 'text/plain', 10);
  const { accepted, problems } = selectAttachableFiles([image, document, fine], 0);
  assert.deepEqual(accepted.map(item => item.name), ['nota.txt']);
  assert.match(problems.join(' '), /foto\.png: a imagem excede 10 MB\./);
  assert.match(problems.join(' '), /autos\.pdf: o arquivo excede 25 MB\./);
});

test('with a full message every new file stays out', () => {
  const { accepted, problems } = selectAttachableFiles([file('a.pdf', 'application/pdf', 10)], 6);
  assert.deepEqual(accepted, []);
  assert.deepEqual(problems, ['Anexe até seis arquivos por mensagem.']);
});
