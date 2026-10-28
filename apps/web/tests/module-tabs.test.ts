import assert from 'node:assert/strict';
import test from 'node:test';
import { followModules, initialFollow, modulePlaces, moduleTabs, type ModuleFollow } from '../src/components/shell/module-tabs';
import { parsePins, togglePin } from '../src/components/shell/pinned-modules';
import { type CanvasResource } from '../src/lib/lume-workspace';

const home: CanvasResource = { kind: 'module', slug: 'command-center', href: '/app/command-center', title: 'Início' };
const caseA: CanvasResource = { kind: 'case', caseId: 'a', folderId: null, href: '/app/vault/cases/a', title: 'Caso A' };

/** Applies each step as the shell does: follow, then close what went stale. */
function run(steps: { tabs: CanvasResource[]; current: CanvasResource | null }[]) {
  let follow: ModuleFollow = initialFollow;
  let tabs: CanvasResource[] = [];
  for (const step of steps) {
    const result = followModules(follow, step.tabs, step.current);
    follow = result.follow;
    tabs = step.tabs.filter(tab => !result.stale.includes(tab));
  }
  return { follow, tabs };
}

test('the modules follow the navigation order and the office flags', () => {
  const ids = (whatsappEnabled: boolean) => moduleTabs({ whatsappEnabled, adsEnabled: false, platformAdmin: false }).map(tab => tab.id);
  assert.deepEqual(ids(false), ['inicio', 'vault', 'calendar', 'office', 'email', 'messages']);
  assert.ok(ids(true).includes('whatsapp'));
  assert.equal(moduleTabs({ whatsappEnabled: false, adsEnabled: false, platformAdmin: false })[1].title, 'Casos');
});

test('pins toggle and read back only a list of module ids', () => {
  assert.deepEqual(togglePin(['inicio', 'vault'], 'vault'), ['inicio']);
  assert.deepEqual(togglePin(['inicio'], 'calc'), ['inicio', 'calc']);
  assert.deepEqual(parsePins('["inicio","calc","inicio"]'), ['inicio', 'calc']);
  for (const raw of [null, '', '{', '{"a":1}', '[1]']) assert.equal(parsePins(raw), null, String(raw));
});

test('a pin saved on the former Escritório module pins both modules it became', () => {
  assert.deepEqual(parsePins('["inicio","agenda","email"]'), ['inicio', 'calendar', 'office', 'email']);
  assert.deepEqual(parsePins('["office","agenda"]'), ['office', 'calendar']);
  assert.deepEqual(parsePins('["calendar"]'), ['calendar']);
  assert.deepEqual(moduleTabs({ whatsappEnabled: false, adsEnabled: false, platformAdmin: false }, parsePins('["agenda"]')).map(tab => tab.id), ['calendar', 'office']);
});

test('a document never becomes the place the Casos tab leads to', () => {
  const doc: CanvasResource = { kind: 'document', document: { kind: 'artifact', id: 'd1' }, href: '/app/documents/d1', title: 'Minuta' };
  const onlyDoc = run([{ tabs: [home, doc], current: doc }]);
  assert.equal(modulePlaces(onlyDoc.follow).vault, undefined);
  const afterCase = run([
    { tabs: [home, caseA], current: caseA },
    { tabs: [home, caseA, doc], current: doc },
  ]);
  assert.equal(modulePlaces(afterCase.follow).vault, 'case:a:');
  assert.deepEqual(afterCase.tabs.map(tab => tab.href), ['/app/command-center', '/app/vault/cases/a', '/app/documents/d1']);
});

test('a revoked place leaves its module on the module start', () => {
  const { follow } = run([
    { tabs: [home, caseA], current: caseA },
    { tabs: [home], current: home },
  ]);
  assert.equal(modulePlaces(follow).vault, undefined);
});
