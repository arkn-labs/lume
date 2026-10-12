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
  test(`as telas de acesso mostram o cartão e, no computador, o vídeo em ${viewport.width}px`, async ({ app, screen, browser }) => {
    await browser.setViewport(viewport);
    for (const [path, heading, button] of [['/sign-in', 'Entre no Lume', 'Entrar'], ['/sign-up', 'Crie sua conta', 'Criar conta'], ['/recover-password', 'Recupere sua senha', 'Solicitar recuperação']]) {
      await app.open(path);
      await expect(screen.getByRole('heading', { level: 1 })).toHaveText(heading);
      await expect(screen.getByRole('button', button)).toBeVisible();
      expect(await browser.evaluate(overflowsHorizontally), path).toBe(false);
      // The phone never loads the video; the computer plays the five-second loop without sound.
      const playing = await browser.evaluate(video);
      if (viewport.width < 1024) expect(playing, path).toBeNull();
      else expect(playing, path).toMatchObject({ loop: true, muted: true, src: '/media/acesso.mp4' });
      await app.screenshot(`acesso${path.replace(/\//g, '-')}-${viewport.width}`);
    }
  });
}
