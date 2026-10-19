import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { ApiSession, uniqueAccount } from './support/accounts';
import { overflowsHorizontally } from './support/fixtures';

const video = () => {
  const element = document.querySelector('video');
  if (!element) return null;
  const { width, height } = element.getBoundingClientRect();
  return { width, height, loop: element.loop, muted: element.muted, src: element.getAttribute('src') };
};

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`o acesso pede o e-mail e abre a senha ou o cadastro em ${viewport.width}px`, async ({ app, screen, browser }) => {
    await browser.setViewport(viewport);
    const access = browser.locator('#access-form');
    const existing = uniqueAccount('Acesso existente');
    await new ApiSession(app.baseUrl!).signIn(existing);

    // The old addresses lead to the card, which asks only for the e-mail.
    await app.open('/sign-up');
    await expect(browser).toHaveURL(/\/\?acesso=criar$/);
    await app.open('/sign-in');
    await expect(browser).toHaveURL(/\/\?acesso=entrar$/);
    await expect(browser.locator('#email')).toBeVisible();
    await expect(browser.locator('#password')).toHaveCount(0);
    await access.getByRole('button', 'Continuar').tap();
    await expect(screen.getByText('Informe um e-mail válido.').first()).toBeVisible();

    // An address without an account opens the sign-up.
    await browser.locator('#email').fill(`nova-${Date.now()}@example.test`);
    await access.getByRole('button', 'Continuar').tap();
    for (const id of ['#name', '#officeName', '#password', '#confirmPassword', '#acceptTerms']) await expect(browser.locator(id)).toBeVisible();
    await expect(browser.locator('#name')).toBeFocused();
    await expect(access.getByRole('button', /^Criar conta$/)).toBeVisible();
    expect(await browser.evaluate(overflowsHorizontally)).toBe(false);
    await app.screenshot(`acesso-cadastro-${viewport.width}`);
    // "Alterar" goes back to the e-mail, which keeps the address typed.
    await access.getByRole('button', 'Alterar').tap();
    await expect(browser.locator('#email')).toHaveValue(/^nova-/);
    await expect(browser.locator('#name')).toHaveCount(0);

    // An invitation keeps its token and says which address to use.
    const invite = 'a'.repeat(43);
    await app.open(`/sign-up?invite=${invite}`);
    await expect(browser).toHaveURL(new RegExp(`/\\?acesso=criar&invite=${invite}$`));
    await expect(screen.getByText('Use o e-mail que recebeu o convite.').first()).toBeVisible();

    // Password recovery keeps its own screen, with the access video on a computer.
    await app.open('/recover-password');
    await expect(screen.getByRole('heading', { level: 1 })).toHaveText('Recupere sua senha');
    expect(await browser.evaluate(overflowsHorizontally)).toBe(false);
    const playing = await browser.evaluate(video);
    if (viewport.width < 1024) expect(playing).toBeNull();
    else expect(playing).toMatchObject({ loop: true, muted: true, src: '/media/acesso.mp4' });

    // An address with an account asks for the password, and signs in.
    await app.open('/');
    await browser.locator('#email').fill(existing.email);
    await access.getByRole('button', 'Continuar').tap();
    await expect(browser.locator('#password')).toBeFocused();
    await expect(browser.locator('#name')).toHaveCount(0);
    await expect(access.getByRole('link', 'Esqueci minha senha')).toHaveAttribute('href', '/recover-password');
    await app.screenshot(`acesso-senha-${viewport.width}`);
    await browser.locator('#password').fill(existing.password);
    await access.getByRole('button', /^Entrar$/).tap();
    await expect(browser).toHaveURL(/\/app\//, { timeout: 60_000 });
  });
}
