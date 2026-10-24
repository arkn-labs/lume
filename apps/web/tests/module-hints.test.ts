import assert from 'node:assert/strict';
import test from 'node:test';
import { moduleHint } from '../src/components/shell/module-hints';
import { availableModuleTabs } from '../src/components/shell/module-tabs';

test('every module that can hold a tab explains itself in a short sentence', () => {
  const tabs = availableModuleTabs({ whatsappEnabled: true, adsEnabled: true, platformAdmin: true });
  assert.ok(tabs.length > 0);
  for (const tab of tabs) {
    const hint = moduleHint(tab.id);
    assert.ok(hint, `${tab.id} has no hint`);
    assert.match(hint, /\.$/, `${tab.id}: a hint is a sentence that ends with a period`);
    assert.ok(hint.length <= 140, `${tab.id}: a hint stays short`);
  }
});

test('places outside the modules have no module hint', () => {
  assert.equal(moduleHint('extra'), undefined);
});
