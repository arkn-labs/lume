import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { overflowsHorizontally } from './support/fixtures';

test('menu de e-mails oferece Resumo e Classificar e só resume após escolher o período', { session: 'admin' }, async ({ app, screen, browser }) => {
  await app.open('/app/email');
  const status = await browser.evaluate(async () => {
    const response = await fetch('/api/integrations/google/status', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    return response.json() as Promise<{ modules: { module: string; granted: boolean; rolledOut: boolean; enabledByOffice: boolean }[] }>;
  });
  test.skip(!status.modules.some(module => module.module === 'gmail' && module.granted && module.rolledOut && module.enabledByOffice), 'Exige Gmail autorizado na conta e2e.');
  let summaries = 0;
  await browser.route('**/api/integrations/google/mail-insights', route => { summaries += 1; return route.continue(); });
  await screen.getByRole('button', 'Opções inteligentes').first().tap();
  await expect(screen.getByRole('menuitem')).toHaveCount(2);
  await expect(screen.getByRole('menuitem', /^Classificar/)).toBeVisible();
  await screen.getByRole('menuitem', /^Resumo/).tap();
  await expect(screen.getByText('Escolha o período do resumo.')).toBeVisible();
  await expect(screen.getByRole('button', 'Dia')).toBeVisible();
  await expect(screen.getByRole('button', 'Semana')).toBeVisible();
  await expect(screen.getByRole('button', 'Mês')).toBeVisible();
  expect(summaries).toBe(0);
  await browser.setViewport({ width: 390, height: 844 });
  expect(await browser.evaluate(overflowsHorizontally)).toBe(false);
});
