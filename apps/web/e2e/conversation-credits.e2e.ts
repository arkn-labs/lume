import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { ApiSession, uniqueAccount } from './support/accounts';
import { signInWithSession } from './support/sign-in';
import { overflowsHorizontally } from './support/fixtures';

test('créditos da conversa usam leitura autenticada e cabem sem sobrepor os controles', {timeout:180_000}, async ({app,screen,browser}) => {
  const api = await new ApiSession(app.baseUrl!).signIn(uniqueAccount('Créditos pessoais'));
  const other = await new ApiSession(app.baseUrl!).signIn(uniqueAccount('Outra cobrança'));
  const {conversation} = await api.json<{conversation:{id:string;title:string}}>('/api/conversations',{json:{title:'Conversa selecionada'}});
  const response = await api.request(`/api/conversation-credits?conversationId=${conversation.id}`);
  expect(response.headers.get('cache-control')).toContain('no-store');
  expect(response.headers.get('set-cookie')).toBe(null);
  const credits = await response.json() as {used:number;calculated:number;exempt:boolean;balance:number;trackingStartedAt:string};
  expect(credits.used).toBe(0); expect(credits.calculated).toBe(0); expect(credits.exempt).toBe(false); expect(credits.balance).toBe(500000);
  expect((await other.request(`/api/conversation-credits?conversationId=${conversation.id}`)).status).toBe(404);
  await signInWithSession({app,screen,browser},api);
  await app.open(`/app/command-center?conversationId=${conversation.id}`);
  for (const width of [1440,390,320]) {
    await browser.setViewport({width,height:900});
    await expect(browser.locator('[aria-label="Créditos usados nesta conversa: 0"]')).toBeVisible({timeout:30_000});
    await expect(browser.locator('[aria-label="Saldo de créditos: 500"]')).toBeVisible();
    const used = (await browser.locator('[aria-label="Créditos usados nesta conversa: 0"]').boundingBox())!;
    const mic = (await screen.getByRole('button','Gravar áudio',{exact:true}).boundingBox())!;
    if (width < 768) expect(used.y).toBeGreaterThanOrEqual(mic.y + mic.height);
    else expect(used.x+used.width).toBeLessThanOrEqual(mic.x);
    if (width < 768) { expect(mic.width).toBeGreaterThanOrEqual(44); expect(mic.height).toBeGreaterThanOrEqual(44); }
    expect(await browser.evaluate(overflowsHorizontally)).toBe(false);
    await app.screenshot(`creditos-conversa-${width}`);
  }
  // A running turn: the chat forwards each streamed data-usage part as this event (agent-chat.tsx).
  // The instance has no AI connection, so the event stands in for the model's stream here.
  const usage = (detail: {calculated:number;exempt:boolean;running:boolean;settled?:boolean}) =>
    browser.evaluate(({id, data}) => { window.dispatchEvent(new CustomEvent('lume:turn-usage', { detail: { conversationId: id, usage: data } })); return null; }, {id: conversation.id, data: detail});
  await usage({calculated:1500,exempt:false,running:true});
  await expect(browser.locator('[aria-label="Créditos usados nesta conversa: 0, mais 1,5 desta resposta em andamento"]')).toBeVisible();
  await expect(screen.getByText('conversa 0 +1,5…')).toBeVisible();
  await expect(browser.locator('[aria-label="Saldo de créditos: 500, cerca de 498,5 ao concluir"]')).toBeVisible();
  await expect(screen.getByText('saldo ≈498,5')).toBeVisible();
  const live = (await browser.locator('[aria-label="Créditos usados nesta conversa: 0, mais 1,5 desta resposta em andamento"]').boundingBox())!;
  const mic = (await screen.getByRole('button','Gravar áudio',{exact:true}).boundingBox())!;
  expect(live.y).toBeGreaterThanOrEqual(mic.y+mic.height);
  expect(await browser.evaluate(overflowsHorizontally)).toBe(false);
  await app.screenshot('creditos-conversa-em-andamento-320');
  const { client } = await api.json<{client:{id:string}}>('/api/agenda/clients/create', {json:{name:'Dhiogo e sócios da Lume Labs Inova Simples para ingresso societário'}});
  await app.open(`/app/agenda/clients/${client.id}?conversationId=${conversation.id}`);
  const context = browser.locator('[aria-label="Contexto da próxima mensagem"]');
  await expect(context).toContainText('Dhiogo e sócios');
  for (const width of [390,320]) {
    await browser.setViewport({width,height:844});
    await usage({calculated:22_262_000,exempt:false,running:true});
    const usageLabel = browser.locator('[aria-label="Créditos usados nesta conversa: 0, mais 22.262 desta resposta em andamento"]');
    await expect(usageLabel).toBeVisible();
    const contextBox = (await context.boundingBox())!;
    const micBox = (await screen.getByRole('button','Gravar áudio',{exact:true}).boundingBox())!;
    const sendBox = (await screen.getByRole('button','Enviar mensagem',{exact:true}).boundingBox())!;
    const creditsBox = (await usageLabel.boundingBox())!;
    expect(contextBox.x+contextBox.width).toBeLessThanOrEqual(micBox.x);
    expect(creditsBox.y).toBeGreaterThanOrEqual(sendBox.y+sendBox.height);
    expect(sendBox.x+sendBox.width).toBeLessThanOrEqual(width);
    expect(await browser.evaluate(overflowsHorizontally)).toBe(false);
    await app.screenshot(`creditos-contexto-longo-${width}`);
  }
  await usage({calculated:2100,exempt:false,running:false});
  await expect(screen.getByText('conversa 0 +2,1')).toBeVisible();
  // Recorded: the totals carry the turn now, so the live amount goes away instead of counting twice.
  await usage({calculated:2100,exempt:false,running:false,settled:true});
  await expect(browser.locator('[aria-label="Créditos usados nesta conversa: 0"]')).toBeVisible();
  await expect(browser.locator('[aria-label="Saldo de créditos: 500"]')).toBeVisible();
  // Another conversation's turn never shows here.
  await browser.evaluate(() => { window.dispatchEvent(new CustomEvent('lume:turn-usage', { detail: { conversationId: 'outra', usage: { calculated: 900, exempt: false, running: true } } })); return null; });
  await expect(browser.locator('[aria-label="Créditos usados nesta conversa: 0"]')).toBeVisible();
  await browser.route('**/api/conversation-credits?**', route => route.abort());
  await browser.evaluate(() => { window.dispatchEvent(new Event('lume:credits-changed')); return null; });
  await expect(browser.locator('[aria-label="Créditos usados nesta conversa: indisponíveis"]')).toBeVisible();
  await browser.unroute('**/api/conversation-credits?**');
  await browser.evaluate(() => { window.dispatchEvent(new Event('lume:credits-changed')); return null; });
  await expect(browser.locator('[aria-label="Saldo de créditos: 500"]')).toBeVisible();
  await api.json('/api/auth/sign-out',{json:{}});
  const expired = await api.request(`/api/conversation-credits?conversationId=${conversation.id}`);
  expect(expired.status).toBe(401); expect(expired.headers.get('cache-control')).toContain('no-store');
});
