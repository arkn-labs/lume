import { expect } from 'e2e';
import { ApiSession, uniqueAccount } from './support/accounts';
import { overflowsHorizontally, test } from './support/fixtures';
import { signInWithSession } from './support/sign-in';

for (const viewport of [{ name: 'desktop', width: 1280, height: 844 }, { name: 'celular', width: 390, height: 844 }]) {
  test(`a atividade do escritório mostra entradas e acessos, com filtros, detalhe e CSV, no ${viewport.name}`, async ({ app, screen, browser }) => {
    await browser.setViewport({ width: viewport.width, height: viewport.height });
    const owner = uniqueAccount('Dona'), guest = uniqueAccount('Parceira'), stranger = uniqueAccount('Estranha');
    const ownerApi = await new ApiSession(app.baseUrl!).signIn(owner);
    await new ApiSession(app.baseUrl!).signIn(guest);
    const strangerApi = await new ApiSession(app.baseUrl!).signIn(stranger);
    await ownerApi.json('/api/collaboration', { json: { action: 'invite', invitation: { email: guest.email } } });
    // Another office's invitation must not show up in this office's activity.
    await strangerApi.json('/api/collaboration', { json: { action: 'invite', invitation: { email: guest.email } } });

    await signInWithSession({ app, screen, browser }, ownerApi);
    await app.open('/app/agenda');
    await screen.getByRole('navigation', 'Visões do escritório').getByRole('link', 'Atividade').tap();
    const list = screen.getByRole('region', 'Atividade do escritório');
    // Creating the account is an entry of the trail; the invitation comes from the module's own log.
    await expect(list.getByText(`${owner.name} criou a conta e aceitou os termos`)).toBeVisible();
    await expect(list.getByText(`${owner.name} criou um convite para ${guest.name}`)).toBeVisible();
    await expect(screen.getByText(stranger.name, { exact: false })).toHaveCount(0);
    await expect(screen.getByText('Entradas', { exact: true })).toBeVisible();

    const categories = screen.getByRole('group', 'Categoria');
    await categories.getByRole('button', 'Integrações').tap();
    await expect(screen.getByText('Nada registrado com estes filtros no período.')).toBeVisible();
    await categories.getByRole('button', 'Compartilhamentos').tap();
    await expect(list.getByText(`${owner.name} criou um convite para ${guest.name}`)).toBeVisible();
    await expect(list.getByText(`${owner.name} criou a conta e aceitou os termos`)).toHaveCount(0);
    // Switching a filter keeps the page: the header stays while only the list reloads.
    await expect(screen.getByRole('heading', 'Atividade')).toBeVisible();

    await categories.getByRole('button', 'Tudo').focus();
    await browser.keyboard.press('Enter');
    await expect(categories.getByRole('button', 'Tudo')).toHaveAttribute('aria-pressed', 'true');

    // The detail opens from the keyboard, with the address masked, and closes back on Escape.
    await list.getByRole('button', `${owner.name} criou a conta e aceitou os termos. Ver detalhes`).focus();
    await browser.keyboard.press('Enter');
    const detail = screen.getByRole('dialog');
    await expect(detail.getByText('Quando')).toBeVisible();
    await expect(detail.getByText(/^10\.\d+\.x\.x$/)).toBeVisible();
    await browser.keyboard.press('Escape');
    await expect(screen.getByRole('dialog')).toHaveCount(0);

    expect(await browser.evaluate(overflowsHorizontally)).toBe(false);
    await app.screenshot(`atividade-escritorio-${viewport.name}`);

    // The CSV carries the full address of the office's own trail, and exporting is itself an event.
    const csv = await ownerApi.request('/api/office/audit/export?dias=7');
    expect(csv.status).toBe(200);
    expect(csv.headers.get('content-type')).toContain('text/csv');
    const text = await csv.text();
    expect(text.split('\r\n')[0].replace(/^﻿/, '')).toBe('data_hora_utc,categoria,quem,o_que,resultado,recurso,ip,regiao,dispositivo,sessao,acao');
    expect(text).toContain('auth.account_created');
    expect(text).not.toContain(stranger.name);
    const after = await ownerApi.json<{ entries: { action: string }[] }>('/api/office/audit?categoria=conteudo');
    expect(after.entries.map(entry => entry.action)).toContain('audit.exported');
  });
}

test('Perfil lista as sessões abertas e encerra a de outro dispositivo', async ({ app, screen, browser }) => {
  const owner = uniqueAccount('Sessoes');
  const laptop = await new ApiSession(app.baseUrl!).signIn(owner);
  const phone = await new ApiSession(app.baseUrl!).signIn(owner);
  await signInWithSession({ app, screen, browser }, laptop);
  await app.open('/app/profile');
  const sessions = screen.getByRole('list', 'Sessões abertas');
  await expect(sessions.getByText('Este dispositivo')).toBeVisible();
  const others = sessions.getByRole('button', /^Encerrar a sessão de /);
  const before = await others.count();
  expect(before).toBeGreaterThan(0);
  await others.first().tap();
  await expect(sessions.getByRole('button', /^Encerrar a sessão de /)).toHaveCount(before - 1);
  // One of the other sessions ended; the trail says so.
  const trail = await laptop.json<{ entries: { action: string }[] }>('/api/office/audit?categoria=acesso');
  expect(trail.entries.map(entry => entry.action)).toContain('auth.session_revoked');
  void phone;
});
