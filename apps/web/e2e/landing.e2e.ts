import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { overflowsHorizontally } from './support/fixtures';

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`a landing mostra as seções, abre as perguntas e leva ao cadastro em ${viewport.width}px`, async ({ app, screen, browser }) => {
    await browser.setViewport(viewport);
    await app.open('/');
    await expect(screen.getByRole('heading', { level: 1 })).toHaveText('Peça ao Lume. Ele lê o caso e prepara a minuta.');
    for (const heading of ['Você pede, acompanha e decide', 'O caso inteiro num só lugar', 'O que sai do Lume, pronto para o processo', 'Tudo parte do caso', 'Perguntas frequentes'])
      await expect(screen.getByRole('heading', { level: 2, name: heading })).toBeVisible();
    expect(await browser.evaluate(overflowsHorizontally)).toBe(false);

    // The answers stay closed until the person opens a question.
    const answer = screen.getByText('Não. Cada escritório acessa apenas os próprios casos e documentos.');
    await expect(answer).toBeHidden();
    await screen.getByText('Outros escritórios veem os meus casos?').tap();
    await expect(answer).toBeVisible();
    await app.screenshot(`landing-${viewport.width}`);

    await screen.getByRole('banner').getByRole('link', 'Criar conta').tap();
    await expect(screen.getByRole('heading', { level: 1 })).toHaveText('Crie sua conta');
  });
}
