import { expect } from 'e2e';
import { ApiSession, uniqueAccount } from './support/accounts';
import { overflowsHorizontally, test } from './support/fixtures';
import { signInWithSession } from './support/sign-in';

test('um escritório novo vê a barra de uso inicial no Plano e no Perfil, sem créditos nem valores, no desktop e no celular', async ({ app, screen, browser }) => {
  const account = uniqueAccount('Uso');
  const api = await new ApiSession(app.baseUrl!).signIn(account);
  // Only the listed shares of extra usage can be bought; anything else is refused before reaching the payment provider.
  expect((await api.request('/api/billing/extra-usage', { json: { percent: 30 } })).status).toBe(400);
  await signInWithSession({ app, screen, browser }, api);

  for (const viewport of [{ width: 1280, height: 844 }, { width: 390, height: 844 }]) {
    await browser.setViewport(viewport);
    await app.open('/app/billing');
    const usage = screen.getByRole('region', 'Uso');
    await expect(usage.getByRole('meter', 'Uso inicial')).toHaveAttribute('aria-valuenow', '0');
    await expect(usage.getByText('0% usado', { exact: true })).toBeVisible();
    await expect(usage.getByText('Para experimentar o Lume. Com o plano, o uso renova todo mês.')).toBeVisible();
    await expect(screen.getByText(/créditos?/i)).toHaveCount(0);
    await expect(screen.getByText(/US\$|\$\d/)).toHaveCount(0);
    expect(await browser.evaluate(overflowsHorizontally)).toBe(false);

    await app.open('/app/profile');
    await expect(screen.getByRole('heading', { level: 2, name: 'Uso' })).toBeVisible();
    await expect(screen.getByRole('meter', 'Uso inicial')).toHaveAttribute('aria-valuenow', '0');
    expect(await browser.evaluate(overflowsHorizontally)).toBe(false);
    await app.screenshot(`uso-perfil-${viewport.width}`);
  }
});
