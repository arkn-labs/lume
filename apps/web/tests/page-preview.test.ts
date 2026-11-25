import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDocxPreviewDocument } from '../src/components/document/page-preview';

test('buildDocxPreviewDocument wraps rendered DOCX markup with a strict CSP and layout styles', () => {
  const html = buildDocxPreviewDocument(
    '<div class="docx-wrapper"><section class="docx"><p>Contrato</p></section></div>',
    '<style>.docx{color:#111}</style>',
  );
  assert.ok(html.startsWith('<!doctype html><html><head><meta charset="utf-8">'));
  assert.ok(
    html.includes(
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:">`,
    ),
  );
  assert.ok(html.includes('<style>.docx{color:#111}</style>'));
  assert.ok(html.includes('<body><div class="docx-wrapper"><section class="docx"><p>Contrato</p></section></div></body>'));
});
