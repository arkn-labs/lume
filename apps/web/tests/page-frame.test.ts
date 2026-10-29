import assert from 'node:assert/strict';
import test from 'node:test';
import { isolatedPage, PAGE_POLICY, PAGE_SANDBOX } from '../src/lib/page-frame';

test('a página do Lume roda só com scripts, sem rede, e a política vem antes de qualquer código dela', () => {
  assert.equal(PAGE_SANDBOX, 'allow-scripts');
  for (const rule of ["default-src 'none'", "connect-src 'none'", "form-action 'none'", "frame-src 'none'", "base-uri 'none'"]) assert.ok(PAGE_POLICY.includes(rule), rule);
  assert.ok(!/https?:|\*/.test(PAGE_POLICY));

  const page = isolatedPage('<!DOCTYPE html><html><head><script>fetch("https://x.test")</script></head><body></body></html>');
  assert.ok(page.startsWith('<!DOCTYPE html><meta http-equiv="Content-Security-Policy"'));
  assert.ok(page.indexOf('Content-Security-Policy') < page.indexOf('<script>'));
  assert.ok(isolatedPage('<div>sem doctype</div>').startsWith('<meta http-equiv="Content-Security-Policy"'));
});
