import assert from 'node:assert/strict';
import test from 'node:test';
import { followModules, initialFollow, modulePlaces, type ModuleFollow } from '../src/components/shell/module-tabs';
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

test('a document never becomes the place the Casos tab leads to', () => {
  const doc: CanvasResource = { kind: 'document', document: { kind: 'artifact', id: 'd1' }, href: '/app/documents/d1', title: 'Minuta' };
  const onlyDoc = run([{ tabs: [home, doc], current: doc }]);
  assert.equal(modulePlaces(onlyDoc.follow).drive, undefined);
  const afterCase = run([
    { tabs: [home, caseA], current: caseA },
    { tabs: [home, caseA, doc], current: doc },
  ]);
  assert.equal(modulePlaces(afterCase.follow).drive, 'case:a:');
  assert.deepEqual(afterCase.tabs.map(tab => tab.href), ['/app/command-center', '/app/vault/cases/a', '/app/documents/d1']);
});

test('a revoked place leaves its module on the module start', () => {
  const { follow } = run([
    { tabs: [home, caseA], current: caseA },
    { tabs: [home], current: home },
  ]);
  assert.equal(modulePlaces(follow).drive, undefined);
});
