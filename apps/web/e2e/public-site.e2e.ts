import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { overflowsHorizontally } from './support/fixtures';

const site = 'https://lume.software';
const publicPaths = ['/', '/termos-de-uso', '/politica-privacidade'];
const meta = (html: string, pattern: RegExp) => pattern.exec(html)?.[1];

// What a crawler gets: server-rendered HTML, no JavaScript, so plain HTTP is the faithful client.
test('o site público entrega SEO no HTML do servidor e mantém as áreas privadas fora do índice', async ({ app }) => {
  const get = (path: string, userAgent = 'Mozilla/5.0') => fetch(new URL(path, app.baseUrl), { headers: { 'user-agent': userAgent }, redirect: 'manual' });
  for (const userAgent of ['Mozilla/5.0', 'Googlebot']) {
    for (const path of [...publicPaths, '/recover-password']) {
      const response = await get(path, userAgent);
      expect(response.status, path).toBe(200);
      const html = await response.text();
      const robots = meta(html, /<meta name="robots" content="([^"]+)"/);
      expect(html, path).toMatch(/<h1[\s>]/);
      if (publicPaths.includes(path)) {
        expect(robots, path).toBe('index, follow');
        expect(response.headers.get('x-robots-tag') ?? '', path).not.toContain('noindex');
        expect(meta(html, /<link rel="canonical" href="([^"]+)"/), path).toBe(`${site}${path}`);
      } else {
        expect(robots, path).toContain('noindex');
      }
    }
    // The access lives on the home page; the old addresses only redirect to it.
    for (const [path, mode] of [['/sign-in', 'entrar'], ['/sign-up', 'criar']]) {
      const response = await get(path, userAgent);
      expect([302, 303, 307, 308], path).toContain(response.status);
      expect(response.headers.get('location'), path).toMatch(new RegExp(`/\\?acesso=${mode}$`));
    }
  }
  // With the access card in a mode, the home page still names itself as the canonical page.
  const signIn = await (await get('/?acesso=entrar')).text();
  expect(meta(signIn, /<link rel="canonical" href="([^"]+)"/)).toBe(`${site}/`);
  const home = await (await get('/')).text();
  const structured = JSON.parse(meta(home, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/) ?? 'null');
  expect(structured).toMatchObject({ '@type': 'WebSite', name: 'Lume', url: `${site}/` });
  expect(meta(home, /<meta property="og:url" content="([^"]+)"/)).toBe(`${site}/`);
  expect(meta(home, /<meta name="description" content="([^"]+)"/)).toMatch(/documentos.*IA.*honorários/);

  const robots = await (await get('/robots.txt')).text();
  expect(robots).toContain(`Sitemap: ${site}/sitemap.xml`);
  expect(robots).toMatch(/^Allow: \/$/m);
  const sitemap = await (await get('/sitemap.xml')).text();
  expect([...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1]).sort()).toEqual(publicPaths.map(path => `${site}${path}`).sort());
  const privateArea = await get('/app');
  expect([302, 303, 307, 308]).toContain(privateArea.status);
  expect(privateArea.headers.get('location')).toMatch(/\/\?acesso=entrar$/);
  expect((await get('/pagina-inexistente-seo')).status).toBe(404);
});

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`a página inicial funciona pelo teclado e fica no tema claro em ${viewport.width}px`, async ({ app, screen, browser }) => {
    await browser.setViewport(viewport);
    await app.open('/');
    await expect(screen.getByRole('heading', { level: 1 })).toHaveText('Lume: o software jurídico que lê o caso e prepara a minuta. Você pede, acompanha e decide.');
    await browser.keyboard.press('Tab');
    await expect(screen.getByRole('link', 'Ir para o conteúdo')).toBeFocused();
    await browser.keyboard.press('Enter');
    expect(new URL(await browser.url()).hash).toBe('#conteudo');

    // The office's dark theme stays in the office: the landing keeps the light tokens.
    await browser.evaluate(() => { localStorage.setItem('k5-theme', 'dark'); return true; });
    await app.open('/');
    const ground = () => {
      const page = document.querySelector('.light');
      return { dark: document.documentElement.classList.contains('dark'), background: page ? getComputedStyle(page).backgroundColor : null };
    };
    expect(await browser.evaluate(ground)).toEqual({ dark: true, background: 'rgb(253, 253, 251)' });
    for (const id of ['hero-title', 'dia-a-dia-title', 'modulos-title', 'perguntas-title', 'cadastro-title']) {
      const section = browser.locator(`#${id}`);
      await section.scrollIntoView();
      await expect(section).toBeVisible();
      expect(await browser.evaluate(overflowsHorizontally), `#${id}`).toBe(false);
    }
    await browser.evaluate(() => { localStorage.removeItem('k5-theme'); return true; });

    // The footer carries the client portal.
    await app.open('/');
    const portal = screen.getByRole('contentinfo').getByRole('link', 'Portal do cliente');
    await portal.scrollIntoView();
    await expect(portal).toHaveAttribute('href', '/client');
    await app.screenshot('acesso-portal-' + viewport.width);
    await portal.tap();
    await expect(browser).toHaveURL('/client/sign-in');
    await expect(screen.getByRole('heading', 'Entre no portal')).toBeVisible();
  });
}
