import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { overflowsHorizontally } from './support/fixtures';

// The title is one line meant to span the viewport; the hero clips overflow, so measure the text itself.
const titleFits = () => {
  const range = document.createRange();
  range.selectNodeContents(document.querySelector('h1')!);
  const { left, right } = range.getBoundingClientRect();
  return left >= 0 && right <= innerWidth;
};

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`a página do Lume Labs mostra o título em Lora inteiro na largura em ${viewport.width}px`, async ({ app, screen, browser }) => {
    await browser.setViewport(viewport);
    await app.open('/labs');
    // The title is drawn in capitals by CSS; its text stays "Lume Labs".
    await expect(screen.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await browser.evaluate(() => document.querySelector('h1')!.textContent)).toBe('Lume Labs');
    expect(await browser.evaluate(() => getComputedStyle(document.querySelector('h1')!).fontFamily)).toMatch(/Lora/i);
    expect(await browser.evaluate(titleFits)).toBe(true);
    expect(await browser.evaluate(overflowsHorizontally)).toBe(false);
    await app.screenshot('labs-' + viewport.width);
  });
}
