import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { overflowsHorizontally } from './support/fixtures';

const video = () => {
  const element = document.querySelector('video');
  if (!element) return null;
  const { width, height } = element.getBoundingClientRect();
  return { width, height, loop: element.loop, muted: element.muted, src: element.getAttribute('src') };
};

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`o acesso fica no cartão da landing e a recuperação mantém o vídeo em ${viewport.width}px`, async ({ app, screen, browser }) => {
    await browser.setViewport(viewport);
    const access = browser.locator('#access-form');

    // The old addresses lead to the card, in their mode.
    await app.open('/sign-in');
    await expect(browser).toHaveURL(/\/\?acesso=entrar$/);
    await expect(browser.locator('#tab-entrar')).toHaveAttribute('aria-selected', 'true');
    await app.open('/sign-up');
    await expect(browser).toHaveURL(/\/\?acesso=criar$/);
    await expect(browser.locator('#tab-criar')).toHaveAttribute('aria-selected', 'true');

    // Sign-up asks for the e-mail first, and "Continuar" opens the rest.
    await access.getByRole('button', 'Continuar').tap();
    await expect(screen.getByText('Informe um e-mail válido.').first()).toBeVisible();
    await expect(browser.locator('#name')).toHaveCount(0);
    await browser.locator('#email').fill('nova@example.test');
    await access.getByRole('button', 'Continuar').tap();
    for (const id of ['#name', '#officeName', '#password', '#confirmPassword', '#acceptTerms']) await expect(browser.locator(id)).toBeVisible();
    await expect(browser.locator('#name')).toBeFocused();
    await expect(access.getByRole('button', /^Criar conta$/)).toBeVisible();
    expect(await browser.evaluate(overflowsHorizontally)).toBe(false);
    await app.screenshot(`acesso-criar-${viewport.width}`);

    // The tab switches the mode and keeps the address; sign-in needs only the password.
    await browser.locator('#tab-entrar').tap();
    await expect(browser.locator('#name')).toHaveCount(0);
    await expect(browser.locator('#email')).toHaveValue('nova@example.test');
    await expect(browser.locator('#password')).toBeVisible();
    await expect(access.getByRole('link', 'Esqueci minha senha')).toHaveAttribute('href', '/recover-password');
    await app.screenshot(`acesso-entrar-${viewport.width}`);

    // An invitation opens the card in its mode, with a line about it, and keeps its token.
    const invite = 'a'.repeat(43);
    await app.open(`/sign-up?invite=${invite}`);
    await expect(browser).toHaveURL(new RegExp(`/\\?acesso=criar&invite=${invite}$`));
    await expect(screen.getByText('Use o e-mail que recebeu o convite.').first()).toBeVisible();

    // Password recovery keeps its own screen, with the access video on a computer.
    await app.open('/recover-password');
    await expect(screen.getByRole('heading', { level: 1 })).toHaveText('Recupere sua senha');
    await expect(screen.getByRole('button', 'Solicitar recuperação')).toBeVisible();
    expect(await browser.evaluate(overflowsHorizontally)).toBe(false);
    const playing = await browser.evaluate(video);
    if (viewport.width < 1024) expect(playing).toBeNull();
    else expect(playing).toMatchObject({ loop: true, muted: true, src: '/media/acesso.mp4' });
  });
}
