import { execFileSync } from 'node:child_process';
import { z } from 'zod';
import { expect } from 'e2e';
import { test, overflowsHorizontally } from './support/fixtures';
import { ApiSession, uniqueAccount } from './support/accounts';
import { signInWithSession } from './support/sign-in';
import { examplesResponse } from '../src/lib/usage-evaluation/contracts';

for (const width of [390, 1440]) {
  test(`uma conferência de memória entra no conjunto privado em ${width}px`, { timeout: 120_000 }, async fixtures => {
    const { app, browser, screen } = fixtures;
    const api = await new ApiSession(process.env.E2E_BASE_URL ?? 'http://localhost:3000').signIn(uniqueAccount(`Avaliação ${width}`));
    const session = await api.json<{ user: { id: string } }>('/api/auth/get-session');
    execFileSync(process.execPath, ['--conditions=react-server', '--import=tsx', 'e2e/support/evaluation-fixture.mts', session.user.id],
      { cwd: process.cwd(), timeout: 30_000, encoding: 'utf8', windowsHide: true });
    const { examples } = examplesResponse.parse(await api.json('/api/evaluation-examples'));
    expect(examples.length).toBe(1);
    await browser.setViewport({ width, height: 900 });
    await signInWithSession(fixtures, api);
    try {
      if (width < 768) {
        await screen.getByRole('button', 'Recolher o Lume', { exact: true }).tap();
        await screen.getByRole('button', /^Mais opções(?:,|$)/).tap();
        await screen.getByRole('button', 'Enviar feedback', { exact: true }).tap();
      } else {
        await screen.getByRole('button', /^Conta de /).tap();
        await screen.getByRole('menuitem', 'Enviar feedback').tap();
      }
      await screen.getByRole('button', 'Avaliar o Lume', { exact: true }).tap();
      await expect(screen.getByRole('heading', 'Avaliar o Lume')).toBeVisible();
      await expect(browser.locator(`[data-evaluation-id="${examples[0].id}"] p.whitespace-pre-wrap`))
        .toHaveText('Prefiro minutas objetivas, com parágrafos curtos.');
      expect(await browser.evaluate(overflowsHorizontally)).toBe(false);
      await screen.getByRole('button', 'Preferência duradoura', { exact: true }).tap();
      await expect(screen.getByText('Memória · Conferido', { exact: true })).toBeVisible();
      const dataset = z.object({ examples: z.array(z.object({ expected: z.string() })) }).parse(await api.json('/api/evaluation-examples?export=1'));
      expect(dataset.examples.map(example => example.expected)).toEqual(['remember']);
      await app.screenshot(`avaliacao-conferida-${width}`);
      await browser.keyboard.press('Escape');
      await expect(screen.getByRole('dialog')).not.toBeVisible();
    } finally {
      const memory = await api.request('/api/agent/memory', { method: 'DELETE' });
      if (!memory.ok && memory.status !== 404) throw new Error(`Limpeza da memória: HTTP ${memory.status}`);
    }
  });
}
