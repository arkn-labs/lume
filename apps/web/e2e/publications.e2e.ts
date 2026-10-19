import { describe, type Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import { oabIdentitySchema, oabSearchInputSchema, oabWatchChangeSchema, type OabJob, type OabWatch } from '../src/lib/judicial/oab-contracts';
import { overflowsHorizontally, test } from './support/fixtures';
import { admin } from './support/accounts';

// The UI exercises a delayed official-source result. Collector and authorization use PostgreSQL tests.
async function djen(browser: Browser) {
  let completed = false;
  let searched: { oabNumber: string; uf: string } | null = null;
  let watches: OabWatch[] = [];
  const job = (): OabJob => ({
    id: 'search-one', status: completed ? 'completed' : 'queued', errorCode: null, errorMessage: null,
    createdAt: '2026-10-17T12:00:00Z', completedAt: completed ? '2026-10-17T12:00:05Z' : null,
    coverage: { from: '2026-10-01', to: '2026-10-17', complete: completed, pagesFetched: completed ? 1 : 0, rejected: 0, totalReported: completed ? 1 : null },
  });
  const publications = () => completed ? [{
    id: 'publication-one', cnjNumber: '0000001-00.2026.8.13.0001', courtName: 'TJMG', body: 'Intime-se para manifestação sobre os documentos juntados.',
    madeAvailableOn: '2026-10-16', publishedOn: null, collectedAt: '2026-10-17T12:00:05Z', revisionKind: 'original',
  }] : [];
  await browser.route('**/api/judicial/oab/**', route => {
    const path = new URL(route.request.url).pathname;
    if (path.endsWith('/state')) return route.fulfill({ json: { source: { kind: 'available', installationId: 'djen', courtName: 'DJEN/CNJ' }, watches } });
    if (path.endsWith('/search') && route.request.method === 'POST') {
      const input = oabSearchInputSchema.parse(JSON.parse(route.request.postData ?? '{}'));
      searched = { oabNumber: input.oabNumber, uf: input.uf };
      return route.fulfill({ json: { job: job(), created: true } });
    }
    if (path.endsWith('/search/search-one')) return route.fulfill({ json: { job: job(), coverage: job().coverage, publications: publications(), nextCursor: null } });
    if (path.endsWith('/watches') && route.request.method === 'POST') {
      const identity = oabIdentitySchema.parse(JSON.parse(route.request.postData ?? '{}'));
      const watch: OabWatch = { ...identity, id: 'watch-one', version: 1, status: 'active', suspendedReason: null, lastSuccessAt: null, nextRunAt: 1792245600000, latestJob: null };
      watches = [watch];
      return route.fulfill({ json: { watch, created: true } });
    }
    if (path.endsWith('/watches/watch-one') && route.request.method === 'PATCH') {
      const input = oabWatchChangeSchema.parse(JSON.parse(route.request.postData ?? '{}'));
      const current = watches[0];
      if (!current || current.version !== input.version) return route.fulfill({ status: 409, json: { error: 'Atualize o acompanhamento.' } });
      const watch = { ...current, version: current.version + 1, status: input.status };
      watches = [watch];
      return route.fulfill({ json: { watch } });
    }
    if (path.endsWith('/watches/watch-one/publications')) return route.fulfill({ json: { publications: publications(), nextCursor: null } });
    return route.fulfill({ status: 404, json: { error: 'Consulta não encontrada.' } });
  });
  return { finish: () => { completed = true; }, searched: () => searched, watches: () => watches };
}

describe('publicações DJEN pela OAB', { session: 'admin' }, () => {
  test('preserva o acompanhamento real e sua pausa após recarregar', async ({ app, screen, browser, sql }) => {
    await app.open('/app/publications');
    await expect(screen.getByRole('button', 'Ativar acompanhamento')).toBeEnabled();
    await screen.getByLabel('Número da OAB').fill('876543210A');
    await screen.getByRole('button', 'Ativar acompanhamento').tap();
    await expect(screen.getByRole('button', 'Pausar OAB 876543210A/SP')).toBeVisible();
    const rows = await sql<{ status: string }>(`SELECT s.status FROM judicial_oab_watch w
      JOIN judicial_subscription s ON s.id=w.subscription_id AND s.office_id=w.office_id
      JOIN office_member m ON m.office_id=w.office_id JOIN "user" u ON u.id=m.user_id
      WHERE w.oab_number=$1 AND w.oab_uf=$2 AND u.email=$3`, ['876543210A', 'SP', admin.email]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe('active');
    await screen.getByRole('button', 'Pausar OAB 876543210A/SP').tap();
    await app.open('/app/publications');
    await expect(screen.getByRole('button', 'Retomar OAB 876543210A/SP')).toBeVisible();
    await screen.getByRole('button', 'Encerrar OAB 876543210A/SP').tap();
    await expect(screen.getByRole('button', 'Retomar OAB 876543210A/SP')).toHaveCount(0);
    expect(await browser.evaluate(overflowsHorizontally)).toBe(false);
  });

  for (const width of [1280, 390]) {
    test(`busca, lê e pausa uma OAB em ${width}px`, async ({ app, screen, browser }) => {
      await browser.setViewport({ width, height: 844 });
      const source = await djen(browser);
      await app.open('/app/publications');
      await expect(screen.getByRole('heading', 'Publicações pela OAB')).toBeVisible();
      await expect(screen.getByText('Nenhuma OAB acompanhada.', { exact: false })).toBeVisible();
      await screen.getByLabel('Número da OAB').fill('12.345a');
      await screen.getByRole('combobox', 'UF da OAB').tap();
      await screen.getByRole('option', 'MG', { exact: true }).tap();
      await screen.getByLabel('Disponibilizada de').fill('2026-10-01');
      await screen.getByLabel('Até', { exact: true }).fill('2026-10-17');
      await screen.getByRole('button', 'Buscar publicações').tap();
      await expect(screen.getByRole('status').filter({ hasText: 'Aguardando coleta' })).toBeVisible();
      expect(source.searched()).toEqual({ oabNumber: '12345A', uf: 'MG' });
      source.finish();
      await expect(screen.getByRole('status').filter({ hasText: 'Consulta concluída' })).toBeVisible();
      await screen.getByText('Ler publicação', { exact: true }).tap();
      await expect(screen.getByText('Intime-se para manifestação sobre os documentos juntados.')).toBeVisible();
      await screen.getByRole('button', 'Ativar acompanhamento').tap();
      await expect(screen.getByRole('button', 'Pausar OAB 12345A/MG')).toBeVisible();
      await screen.getByRole('button', 'Pausar OAB 12345A/MG').tap();
      await expect(screen.getByText('Pausado', { exact: true })).toBeVisible();
      expect(source.watches()[0]?.status).toBe('paused');
      expect(await browser.evaluate(overflowsHorizontally)).toBe(false);
    });
  }

  test('expõe a indisponibilidade da fonte sem simular resultados', async ({ app, screen, browser }) => {
    await browser.route('**/api/judicial/oab/state', route => route.fulfill({ json: {
      source: { kind: 'unavailable', reason: 'live_disabled', installationId: 'djen' }, watches: [],
    } }));
    await app.open('/app/publications');
    await expect(screen.getByRole('status').filter({ hasText: 'O acesso ao DJEN está desativado' })).toBeVisible();
    await expect(screen.getByRole('button', 'Buscar publicações')).toBeDisabled();
    await expect(screen.getByText('Nenhuma publicação encontrada neste período.')).toHaveCount(0);
  });
});
