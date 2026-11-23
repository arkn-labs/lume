import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileKind } from '../src/lib/file-kind.ts';

test('a file thumbnail follows the extension, as on the web', () => {
  assert.equal(fileKind('contrato-honorarios.pdf'), 'pdf');
  assert.equal(fileKind('timbrado-escritorio.DOCX'), 'doc');
  assert.equal(fileKind('anotacoes-reuniao.txt'), 'doc');
  assert.equal(fileKind('custas.xlsx'), 'sheet');
  assert.equal(fileKind('foto.jpeg '), 'image');
  assert.equal(fileKind('pacote.zip'), 'file');
});

test('a name without a known extension falls back to the media type', () => {
  assert.equal(fileKind('peticao', 'application/pdf'), 'pdf');
  assert.equal(fileKind('scan', 'image/png'), 'image');
  assert.equal(fileKind('planilha', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'), 'sheet');
  assert.equal(fileKind('minuta', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'), 'doc');
  assert.equal(fileKind('notas', 'text/plain'), 'doc');
  assert.equal(fileKind('dados', 'application/octet-stream'), 'file');
  assert.equal(fileKind('x.pdf', 'image/png'), 'pdf');
});
