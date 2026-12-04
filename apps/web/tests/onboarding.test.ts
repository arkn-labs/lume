import { testDb as db } from './test-setup';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { tutorialSteps, type TutorialAccess } from '../src/lib/onboarding';
import { checklistStepIds, onboardingUpdate } from '../src/lib/onboarding-checklist';
import { needsOnboardingWizard, onboardingState, savedWizardStep, shouldShowOnboardingPrompt, tourStep, updateOnboarding } from '../src/lib/onboarding-state';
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

test('o wizard multi-step redireciona contas novas até concluir ou pular, e persiste a etapa atual', async () => {
  const ana = await person('Ana');
  const bia = await person('Bia');
  assert.equal(await needsOnboardingWizard(ana), true);
  assert.equal(await savedWizardStep(ana), 'welcome');

  await updateOnboarding(ana, { wizardStep: 'office' });
  assert.equal(await needsOnboardingWizard(ana), true);
  assert.equal(await savedWizardStep(ana), 'office');

  await updateOnboarding(ana, { wizardComplete: true });
  assert.equal(await needsOnboardingWizard(ana), false);
  assert.equal(await shouldShowOnboardingPrompt(ana), false);

  await updateOnboarding(bia, { wizardSkip: true });
  assert.equal(await needsOnboardingWizard(bia), false);
  assert.equal(await shouldShowOnboardingPrompt(bia), true);

  await updateOnboarding(bia, { wizardPromptIgnore: true });
  assert.equal(await shouldShowOnboardingPrompt(bia), false);
});

test('o tour guarda na conta a escolha de sair, sem reabrir em outro navegador', async () => {
  const ana = await person('Ana'); const bia = await person('Bia');
  assert.equal(await tourStep(ana), null);
  await updateOnboarding(ana, { tour: 'dismissed' });
  assert.equal(await tourStep(ana), 'dismissed');
  await updateOnboarding(ana, { tour: 'vault' });
  assert.equal(await tourStep(ana), 'vault');
  assert.equal(await tourStep(bia), null);
  assert.equal(onboardingUpdate.safeParse({ tour: 'qualquer' }).success, false);
  assert.equal(onboardingUpdate.safeParse({ skip: 'case_open', dismiss: true }).success, false);
});

test('os 5 passos do checklist guiado se marcam pelos registros reais do próprio escritório', async () => {
  const ana = await person('Ana'); const bia = await person('Bia');
  assert.deepEqual(await states(ana), {
    case_open: 'pending',
    case_docs: 'pending',
    agent_draft: 'pending',
    verify_sources: 'pending',
    export_branded: 'pending',
  });

  const caseId = randomUUID();
  await db.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(caseId, ana.officeId, 'Inventário', ana.userId);
  assert.equal((await states(ana)).case_open, 'done');

  const documentId = randomUUID();
  await db.prepare(`INSERT INTO vault_document(id,office_id,case_id,scope,original_name,stored_name,mime_type,byte_size,sha256,status,created_by)
    VALUES(?,?,?,'case','peticao.pdf',?,'application/pdf',10,'x','processing',?)`).run(documentId, ana.officeId, caseId, `stored-${documentId}`, ana.userId);
  assert.deepEqual(await states(ana), {
    case_open: 'done',
    case_docs: 'done',
    agent_draft: 'processing',
    verify_sources: 'pending',
    export_branded: 'pending',
  });
  assert.equal((await onboardingState(ana)).checklist?.caseId, caseId);
  assert.deepEqual(await states(bia), {
    case_open: 'pending',
    case_docs: 'pending',
    agent_draft: 'pending',
    verify_sources: 'pending',
    export_branded: 'pending',
  });

  await db.prepare("UPDATE vault_document SET status='ready' WHERE id=?").run(documentId);
  assert.equal((await states(ana)).agent_draft, 'pending');

  const artifactId = randomUUID();
  await db.prepare(`INSERT INTO ai_artifact(id,office_id,user_id,title,content,kind,version)
    VALUES(?,?,?,?,?,'document',1)`).run(artifactId, ana.officeId, ana.userId, 'Petição Inicial', '# Petição Inicial\nTexto.', );
  assert.equal((await states(ana)).agent_draft, 'done');
  assert.equal((await onboardingState(ana)).checklist?.artifactId, artifactId);

  await db.prepare(`INSERT INTO artifact_human_review(artifact_id,artifact_version,item_key,decision,note,user_id)
    VALUES(?,1,'cit-1','confirmed','Conferida',?)`).run(artifactId, ana.userId);
  assert.equal((await states(ana)).verify_sources, 'done');

  await db.prepare(`INSERT INTO office_audit_event(id,office_id,action,category,sensitivity,actor_kind,actor_user_id,retention,details)
    VALUES(?,?,'artifact.exported','conteudo','sensivel','owner',?,'conteudo','{}'::jsonb)`).run(randomUUID(), ana.officeId, ana.userId);
  assert.equal((await onboardingState(ana)).checklist, null);
});

test('pular e dispensar ficam guardados para o escritório', async () => {
  const ana = await person('Ana'); const bia = await person('Bia');
  await Promise.all([updateOnboarding(ana, { skip: 'case_open' }), updateOnboarding(ana, { skip: 'export_branded' })]);
  await updateOnboarding(ana, { skip: 'case_open' });
  assert.deepEqual(await states(ana), {
    case_open: 'skipped',
    case_docs: 'pending',
    agent_draft: 'pending',
    verify_sources: 'pending',
    export_branded: 'skipped',
  });

  await db.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(randomUUID(), ana.officeId, 'Caso', ana.userId);
  assert.equal((await states(ana)).case_open, 'done');

  await updateOnboarding(ana, { tour: 'completed' });
  assert.equal((await updateOnboarding(ana, { dismiss: true })).checklist, null);
  assert.equal(await tourStep(ana), 'completed');
  assert.equal((await onboardingState(ana)).checklist, null);
  assert.notEqual((await onboardingState(bia)).checklist, null);

  for (const skip of checklistStepIds) await updateOnboarding(bia, { skip });
  assert.equal((await onboardingState(bia)).checklist, null);
});
