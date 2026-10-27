import { testDb as db } from './test-setup';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { tutorialSteps, type TutorialAccess } from '../src/lib/onboarding';
import { onboardingUpdate } from '../src/lib/onboarding-checklist';
import { onboardingState, tourStep, updateOnboarding } from '../src/lib/onboarding-state';
import { ensureOfficeForUser } from '../src/lib/offices';

const everyone: TutorialAccess = { whatsappEnabled: false, adsEnabled: false, platformAdmin: false };
test('o tutorial só oferece os módulos permitidos', () => {
  const ids = (access: TutorialAccess) => tutorialSteps(access).map(step => step.id);
  for (const id of ['whatsapp', 'ads', 'admin', 'research']) assert.equal(ids(everyone).includes(id), false);
  assert.equal(ids({ ...everyone, whatsappEnabled: true }).includes('whatsapp'), true);
  assert.equal(ids({ ...everyone, adsEnabled: true }).includes('ads'), true);
  assert.equal(ids({ ...everyone, platformAdmin: true }).includes('admin'), true);
  assert.equal(ids(everyone).at(-1), 'finish');
});

async function person(name: string) {
  const id = randomUUID();
  await db.prepare('INSERT INTO "user"(id,name,email,"emailVerified","createdAt","updatedAt","officeName") VALUES(?,?,?,false,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,?)')
    .run(id, name, `${id}@onboarding.test`, `${name} Advocacia`);
  const office = await ensureOfficeForUser(db, { id, officeName: `${name} Advocacia` });
  return { userId: id, officeId: office.officeId };
}

const states = async (owner: { userId: string; officeId: string }) =>
  Object.fromEntries((await onboardingState(owner)).checklist?.steps.map(step => [step.id, step.state]) ?? []);

test('o tour guarda na conta a escolha de sair, sem reabrir em outro navegador', async () => {
  const ana = await person('Ana'); const bia = await person('Bia');
  assert.equal(await tourStep(ana), null);
  await updateOnboarding(ana, { tour: 'dismissed' });
  assert.equal(await tourStep(ana), 'dismissed');
  await updateOnboarding(ana, { tour: 'vault' });
  assert.equal(await tourStep(ana), 'vault');
  // Another office keeps its own place, and only known places are accepted.
  assert.equal(await tourStep(bia), null);
  assert.equal(onboardingUpdate.safeParse({ tour: 'qualquer' }).success, false);
  assert.equal(onboardingUpdate.safeParse({ skip: 'client', dismiss: true }).success, false);
});

test('os primeiros passos se marcam pelos registros do próprio escritório', async () => {
  const ana = await person('Ana'); const bia = await person('Bia');
  assert.deepEqual(await states(ana), { client: 'pending', case: 'pending', lume: 'pending', task: 'pending' });

  await db.prepare("INSERT INTO crm_client(id,office_id,name,stage,created_at,updated_at) VALUES(?,?,?,'active',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)").run(randomUUID(), ana.officeId, 'Cliente');
  const caseId = randomUUID();
  await db.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(caseId, ana.officeId, 'Inventário', ana.userId);
  const documentId = randomUUID();
  await db.prepare(`INSERT INTO vault_document(id,office_id,case_id,scope,original_name,stored_name,mime_type,byte_size,sha256,status,created_by)
    VALUES(?,?,?,'case','peticao.pdf',?,'application/pdf',10,'x','processing',?)`).run(documentId, ana.officeId, caseId, `stored-${documentId}`, ana.userId);
  assert.deepEqual(await states(ana), { client: 'done', case: 'done', lume: 'processing', task: 'pending' });
  assert.equal((await onboardingState(ana)).checklist?.caseId, caseId);
  // Bia's office sees none of Ana's records.
  assert.deepEqual(await states(bia), { client: 'pending', case: 'pending', lume: 'pending', task: 'pending' });

  await db.prepare("UPDATE vault_document SET status='ready' WHERE id=?").run(documentId);
  assert.equal((await states(ana)).lume, 'pending');
  const conversationId = randomUUID();
  await db.prepare("INSERT INTO ai_conversation(id,office_id,user_id,title) VALUES(?,?,?,'Conversa')").run(conversationId, ana.officeId, ana.userId);
  // A request with no case or document in context does not count.
  const submit = (scope: object) => db.prepare(`INSERT INTO content_submission(id,office_id,user_id,conversation_id,message_id,request_text,scope,inputs,content_policy)
    VALUES(?,?,?,?,?,'Resuma',?::jsonb,'[]'::jsonb,'{}'::jsonb)`).run(randomUUID(), ana.officeId, ana.userId, conversationId, randomUUID(), JSON.stringify(scope));
  await submit({ documentIds: [], researchReferenceIds: [] });
  assert.equal((await states(ana)).lume, 'pending');
  await submit({ caseId, documentIds: [], researchReferenceIds: [] });
  assert.equal((await states(ana)).lume, 'done');

  // A task without a due date is not the step; one with a date finishes the list, which then leaves.
  const task = (dueOn: string | null) => db.prepare(`INSERT INTO agenda_activity(id,office_id,kind,title,status,due_on,created_by,created_at,updated_at)
    VALUES(?,?,'task','Protocolar','pending',?,?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`).run(randomUUID(), ana.officeId, dueOn, ana.userId);
  await task(null);
  assert.equal((await states(ana)).task, 'pending');
  await task('2026-11-03');
  assert.equal((await onboardingState(ana)).checklist, null);
});

test('pular e dispensar ficam guardados para o escritório', async () => {
  const ana = await person('Ana'); const bia = await person('Bia');
  await Promise.all([updateOnboarding(ana, { skip: 'client' }), updateOnboarding(ana, { skip: 'task' })]);
  await updateOnboarding(ana, { skip: 'client' });
  assert.deepEqual(await states(ana), { client: 'skipped', case: 'pending', lume: 'pending', task: 'skipped' });
  // A skipped step that gets done counts as done.
  await db.prepare("INSERT INTO crm_client(id,office_id,name,stage,created_at,updated_at) VALUES(?,?,?,'active',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)").run(randomUUID(), ana.officeId, 'Cliente');
  assert.equal((await states(ana)).client, 'done');
  // Skipping does not touch the tour, and dismissing keeps the tour's place.
  await updateOnboarding(ana, { tour: 'completed' });
  assert.equal((await updateOnboarding(ana, { dismiss: true })).checklist, null);
  assert.equal(await tourStep(ana), 'completed');
  assert.equal((await onboardingState(ana)).checklist, null);
  assert.notEqual((await onboardingState(bia)).checklist, null);
  // Skipping every remaining step also closes the list.
  for (const skip of ['client', 'case', 'lume', 'task'] as const) await updateOnboarding(bia, { skip });
  assert.equal((await onboardingState(bia)).checklist, null);
});
