import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { overflowsHorizontally } from './support/fixtures';

const heading = 'O software jurídico que lê o caso e prepara a minuta. Você pede, acompanha e decide.';

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`a landing mostra o acesso, as seções e as perguntas em ${viewport.width}px`, async ({ app, screen, browser }) => {
    await browser.setViewport(viewport);
    await app.open('/');
    await expect(screen.getByRole('heading', { level: 1 })).toHaveText(heading);
    // The access opens in "Criar conta", with only the e-mail.
    await expect(browser.locator('#tab-criar')).toHaveAttribute('aria-selected', 'true');
    await expect(browser.locator('#email')).toBeVisible();
    await app.screenshot(`landing-hero-${viewport.width}`);

    for (const name of ['O dia a dia do escritório, mais leve', 'Deixe com o Lume', 'Nada sai sem você', 'Risque da lista', 'Tudo parte do caso', 'Faz o trabalho. Guarda o sigilo.', 'Perguntas frequentes', 'Crie sua conta no Lume'])
      await expect(screen.getByRole('heading', { level: 2, name })).toBeAttached();
    expect(await browser.evaluate(overflowsHorizontally)).toBe(false);

    // The carousel pauses on request.
    const pause = screen.getByRole('button', 'Pausar a animação');
    await pause.scrollIntoView();
    await pause.tap();
    await expect(screen.getByRole('button', 'Retomar a animação')).toHaveAttribute('aria-pressed', 'true');
    await app.screenshot(`landing-carrossel-${viewport.width}`);

    // The answers stay closed until the person opens a question.
    const answer = screen.getByText('Não. Cada escritório acessa apenas os próprios casos e documentos.');
    await expect(answer).toBeHidden();
    const question = screen.getByText('Outros escritórios veem os meus casos?');
    await question.scrollIntoView();
    await question.tap();
    await expect(answer).toBeVisible();

    // Past the hero, the header shows; its "Entrar" turns the hero's card to sign-in.
    await screen.getByRole('heading', { level: 2, name: 'Crie sua conta no Lume' }).scrollIntoView();
    await app.screenshot(`landing-cadastro-${viewport.width}`);
    const enter = screen.getByRole('banner').getByRole('link', 'Entrar');
    await expect(enter).toBeVisible();
    await enter.tap();
    await expect(browser.locator('#tab-entrar')).toHaveAttribute('aria-selected', 'true');
    await expect(browser.locator('#email')).toBeFocused();
    // The closing card keeps its own mode.
    await expect(browser.locator('#cadastro-tab-criar')).toHaveAttribute('aria-selected', 'true');
  });
}
