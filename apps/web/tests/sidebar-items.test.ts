import assert from 'node:assert/strict';
import test from 'node:test';
import { activeSidebarLink, experimentalModules, HOME_HREF, recentConversations, sectionOf, sidebarLinks, type ExperimentalAccess } from '../src/components/shell/sidebar-items';

const none: ExperimentalAccess = { whatsappEnabled: false, adsEnabled: false, locked: [] };

test('the sidebar links Cofre, Agenda, Mensagens, Escritório, Financeiro and Playbooks in that order', () => {
  assert.deepEqual(sidebarLinks.map(link => [link.label, link.href]), [
    ['Cofre', '/app/vault'], ['Agenda', '/app/calendar'], ['Mensagens', '/app/messages'], ['Escritório', '/app/office'], ['Financeiro', '/app/finance'], ['Playbooks', '/app/playbooks'],
  ]);
});

test('the logo and Novo pedido lead to Início, which no place link claims', () => {
  assert.equal(HOME_HREF, '/app/command-center');
  assert.equal(sectionOf(HOME_HREF), 'command-center');
  assert.equal(activeSidebarLink(HOME_HREF), null);
});

test('the link for the place on screen is the active one', () => {
  assert.equal(activeSidebarLink('/app/vault'), 'drive');
  assert.equal(activeSidebarLink('/app/vault?tab=recentes&folderId=f'), 'drive');
  assert.equal(activeSidebarLink('/app/vault/cases/a'), 'drive');
  assert.equal(activeSidebarLink('/app/vault/files/f1'), 'drive');
  assert.equal(activeSidebarLink('/app/documents/d1'), 'drive');
  assert.equal(activeSidebarLink('/app/calendar?view=tasks'), 'agenda');
  assert.equal(activeSidebarLink('/app/email'), 'messages');
  assert.equal(activeSidebarLink('/app/whatsapp'), 'messages');
  assert.equal(activeSidebarLink('/app/office/clients/c1'), 'office');
  assert.equal(activeSidebarLink('/app/playbooks/revisao-nda'), 'playbooks');
  assert.equal(activeSidebarLink('/app/command-center'), null);
  assert.equal(activeSidebarLink('/app/finance'), 'finance');
  assert.equal(activeSidebarLink('/app/finance/contas'), 'finance');
  assert.equal(activeSidebarLink('/app/honorarios'), 'finance');
});

test('Experimental lists the released modules in test, in the navigation order', () => {
  assert.deepEqual(experimentalModules(none).map(item => item.slug), ['publications', 'petition-models', 'dataset-review', 'calc']);
  // Pesquisa is not released; the modules that come with the plan never show here.
  for (const slug of ['research', 'drive', 'vault', 'email', 'whatsapp', 'messages', 'finance']) assert.equal(experimentalModules({ ...none, whatsappEnabled: true }).some(item => item.slug === slug), false, slug);
});

test('Anúncios shows only where the office has it', () => {
  assert.equal(experimentalModules(none).some(item => item.slug === 'ads'), false);
  assert.equal(experimentalModules({ ...none, adsEnabled: true }).at(-1)?.slug, 'ads');
});

test('a module the office has not opened stays listed, marked locked', () => {
  const modules = experimentalModules({ ...none, locked: ['calc'] });
  assert.equal(modules.find(item => item.slug === 'calc')?.locked, true);
  assert.equal(modules.find(item => item.slug === 'publications')?.locked, false);
  assert.equal(modules.find(item => item.slug === 'calc')?.href, '/app/calc');
});

test('Recentes shows the eight newest conversations', () => {
  const conversations = Array.from({ length: 10 }, (_, index) => ({ id: `c${index}`, updatedAt: new Date(Date.UTC(2026, 0, index + 1)).toISOString() }));
  const recent = recentConversations(conversations);
  assert.equal(recent.length, 8);
  assert.equal(recent[0].id, 'c9');
  assert.equal(recent.at(-1)?.id, 'c2');
});
