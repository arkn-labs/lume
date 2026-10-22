import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect } from 'e2e';
import { describe } from '@e2e-dev/web';
import { test, overflowsHorizontally } from './support/fixtures';
import { ApiSession, uniqueAccount } from './support/accounts';
import { signInWithSession } from './support/sign-in';

async function administrator(baseUrl: string) {
  // The CI database keeps offices from earlier runs: the office name must be as unique as the email.
  const base = uniqueAccount('Uso admin');
  const account = { ...base, officeName: `Uso ${base.email.split('@')[0].replace('uso-admin-', '')} Advocacia` };
  const api = await new ApiSession(baseUrl).signIn(account);
  await promisify(execFile)(process.execPath, ['--import', 'tsx', 'scripts/platform-admin.ts', 'grant', '--email', account.email], { windowsHide: true });
  return { api, account };
}

describe('uso da plataforma', () => {
for (const width of [1280, 390]) {
  test(`mostra consumo, recursos e falhas por cliente e período em ${width}px`, async ({ app, browser, screen }) => {
    const { api, account } = await administrator(app.baseUrl!);
    await browser.setViewport({ width, height: 844 });
    await signInWithSession({ app, browser, screen }, api);
    await app.open('/app/admin/usage');
    await expect(screen.getByRole('link', 'Uso', { exact: true })).toHaveAttribute('aria-current', 'page');
    for (const heading of ['Custo de IA por dia', 'Custo por cliente', 'Custo por tarefa', 'Recursos mais usados', 'Ferramentas do Lume']) {
      await expect(screen.getByRole('heading', heading)).toBeVisible();
    }
    // A filter reloads the section in place: the administration's header and tabs stay on screen.
    await screen.getByRole('button', 'Falhas').tap();
    await expect(browser).toHaveURL('/app/admin/usage?secao=falhas');
    await expect(screen.getByRole('heading', 'Falhas recentes')).toBeVisible();
    await expect(screen.getByRole('heading', 'Administração')).toBeVisible();
    await screen.getByRole('button', 'Visão geral').tap();
    await expect(browser).toHaveURL('/app/admin/usage');
    await screen.getByRole('button', 'Período: últimos 30 dias').focus();
    await browser.keyboard.press('Enter');
    await screen.getByRole('menuitem', 'Últimos 7 dias').tap();
    await expect(browser).toHaveURL('/app/admin/usage?days=7');
    await screen.getByRole('button', 'Cliente: Todos').tap();
    await screen.getByRole('menuitem', account.officeName).tap();
    await expect(screen.getByRole('button', `Cliente: ${account.officeName}`)).toBeVisible();
    // A new office has used nothing yet: every block says so instead of showing zeros.
    await expect(screen.getByText('Nenhuma chamada de IA no período.').first()).toBeVisible();
    await expect(screen.getByText('Nenhum recurso usado no período.')).toBeVisible();
    await expect(screen.getByText('Nenhuma falha registrada no período.').first()).toBeVisible();
    expect(await browser.evaluate(overflowsHorizontally)).toBe(false);
    await app.screenshot(`admin-usage-${width}`);
  });
}
});
