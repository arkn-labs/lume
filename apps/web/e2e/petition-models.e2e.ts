import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { modelResultSchema, modelsListSchema } from '../src/lib/petition-models/contracts';
import { ApiSession, uniqueAccount } from './support/accounts';
import { signInWithSession } from './support/sign-in';
import { overflowsHorizontally } from './support/fixtures';

test('modelos: criar texto pessoal, instanciar no editor, preservar a base, filtrar e usar no celular', { timeout: 240_000 }, async ({ app, screen, browser }) => {
  const api = await new ApiSession(app.baseUrl!).signIn(uniqueAccount('Modelos de petição'));
  const original = modelResultSchema.parse(await api.json('/api/petition-models/base/juntada-de-documentos?version=1')).model;
  await signInWithSession({ app, screen, browser }, api);
  await app.open('/app/petition-models');
  await expect(screen.getByRole('heading', 'Modelos de petição BETA')).toBeVisible();
  await screen.getByRole('button', 'Novo modelo').focus();
  await browser.keyboard.press('Enter');
  await screen.getByLabel('Título do modelo').fill('Requerimento pessoal de conferência');
  await screen.getByLabel('Descrição').fill('Texto reutilizável da verificação');
  await screen.getByLabel('Texto do modelo').fill('Requer [providência] para [parte], conforme os documentos conferidos.');
  await screen.getByRole('button', 'Salvar modelo').tap();
  await expect(screen.getByRole('dialog', 'Requerimento pessoal de conferência')).toBeVisible();
  const own = modelsListSchema.parse(await api.json('/api/petition-models?source=own')).items[0];
  expect(own.title).toBe('Requerimento pessoal de conferência');
  await screen.getByLabel('Título do documento').fill('Documento adaptado da conferência');
  await screen.getByRole('button', 'Criar documento').tap();
  await expect(browser).toHaveURL(/\/app\/documents\//);
  const editor = screen.getByRole('textbox', 'Texto do documento');
  await expect(editor).toContainText('Requer [providência]');
  await editor.fill('Requer a juntada dos documentos da parte representada.');
  await expect(screen.getByText('Salvo', { exact: true })).toBeVisible();
  const artifactId = new URL(await browser.url()).pathname.split('/').at(-1);
  await expect.poll(async () => (await api.json<{ artifact: { content: string } }>(`/api/artifacts/${artifactId}`)).artifact.content).toContain('juntada dos documentos');
  expect(modelResultSchema.parse(await api.json(`/api/petition-models/own/${own.id}?version=1`)).model.content).toContain('[providência]');

  await app.open('/app/petition-models');
  await screen.getByRole('button', 'Abrir modelo Juntada de documentos').tap();
  await screen.getByRole('button', 'Duplicar nos meus modelos').tap();
  await expect(screen.getByRole('dialog', 'Juntada de documentos (cópia)')).toBeVisible();
  await screen.getByRole('button', 'Editar modelo').tap();
  await screen.getByLabel('Texto do modelo').fill('Minha base de juntada para [parte].');
  await screen.getByRole('button', 'Salvar modelo').tap();
  await expect(screen.getByRole('dialog', 'Juntada de documentos (cópia)')).toContainText('Minha base de juntada');
  expect(modelResultSchema.parse(await api.json('/api/petition-models/base/juntada-de-documentos?version=1')).model.content).toBe(original.content);
  await browser.keyboard.press('Escape');
  await screen.getByLabel('Buscar modelos').fill('nenhum-modelo-com-este-titulo');
  await screen.getByRole('button', 'Buscar', { exact: true }).tap();
  await expect(screen.getByText('Nenhum modelo para estes filtros.')).toBeVisible();
  expect(await browser.evaluate(overflowsHorizontally)).toBe(false);

  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/app/petition-models');
  await screen.getByRole('button', 'Novo modelo').tap();
  await screen.getByLabel('Título do modelo').fill('Modelo pelo celular');
  await screen.getByLabel('Texto do modelo').fill('Texto próprio pelo celular para [parte].');
  expect(await browser.evaluate(overflowsHorizontally)).toBe(false);
  await screen.getByRole('button', 'Salvar modelo').scrollIntoView();
  await screen.getByRole('button', 'Salvar modelo').tap();
  await expect(screen.getByRole('dialog', 'Modelo pelo celular')).toBeVisible();
  await screen.getByRole('button', 'Criar documento').scrollIntoView();
  await screen.getByRole('button', 'Criar documento').tap();
  await expect(browser).toHaveURL(/\/app\/documents\//);
  await expect(editor).toContainText('Texto próprio pelo celular');
  expect(await browser.evaluate(overflowsHorizontally)).toBe(false);
});

test('modelos: carregamento, erro de consulta e recuperação preservam os controles', async ({ app, screen, browser }) => {
  const api = await new ApiSession(app.baseUrl!).signIn(uniqueAccount('Falha modelos'));
  await signInWithSession({ app, screen, browser }, api);
  let release = () => {};
  const hold = new Promise<void>(resolve => { release = resolve; });
  await browser.route('**/api/petition-models?*', async route => {
    await hold;
    await route.fulfill({ status: 503, json: { error: 'Não foi possível carregar os modelos.' } });
  });
  await browser.goto('/app/petition-models', { waitUntil: 'domcontentloaded' });
  await expect(screen.getByRole('status', 'Carregando modelos')).toBeVisible();
  release();
  // Next's route announcer is an alert too, so look for the page's message itself.
  await expect(screen.getByText('Não foi possível carregar os modelos.').first()).toBeVisible();
  await browser.unroute('**/api/petition-models?*');
  await screen.getByRole('button', 'Tentar novamente').tap();
  await expect(screen.getByRole('button', 'Abrir modelo Juntada de documentos')).toBeVisible();
  await screen.getByLabel('Origem').tap();
  await screen.getByRole('option', 'Meus modelos').tap();
  await expect(screen.getByText('Nenhum modelo para estes filtros.')).toBeVisible();
});
