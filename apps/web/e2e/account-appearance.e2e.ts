import { describe, test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { ApiSession, admin } from './support/accounts';
import { overflowsHorizontally } from './support/fixtures';

function renderedContrast() {
  const probe = document.createElement('span');
  probe.style.display = 'none'; document.body.append(probe);
  const luminance = (token:string) => {
    probe.style.color = `var(${token})`;
    const rgb = getComputedStyle(probe).color.match(/[\d.]+/g)!.slice(0,3).map(Number).map(value=> {
      const channel=value/255; return channel<=.04045 ? channel/12.92 : ((channel+.055)/1.055)**2.4;
    });
    return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
  };
  const contrast = (foreground:string,background:string) => {
    const values=[luminance(foreground),luminance(background)].sort((a,b)=>a-b);
    return (values[1]+.05)/(values[0]+.05);
  };
  const result = {brand:contrast('--brand-foreground','--brand'),ink:contrast('--brand-ink','--background')};
  probe.remove(); return result;
}

const brandOf = { dark: '#e08a6b', light: '#8bb7e8' } as const;

describe('cor do Lume', { session: 'admin' }, () => {
  test('azul no claro, laranja no escuro, sem seletor na conta', async ({ app, browser, screen }) => {
    if (!app.baseUrl) throw new Error('A prova exige o servidor isolado.');
    const api = await new ApiSession(app.baseUrl).signIn(admin);
    expect((await api.request('/api/profile/appearance', { method: 'PATCH', json: { accent: 'red' } })).status).toBe(400);
    expect((await api.request('/api/profile/appearance', { method: 'PATCH', json: { accent: 'green' }, origin: 'https://untrusted.test' })).status).toBe(403);
    await browser.setViewport({ width: 1440, height: 900 });
    await app.open('/app/command-center');
    const theme = async () => browser.evaluate(() => document.documentElement.classList.contains('dark') ? 'dark' as const : 'light' as const);
    const brand = async () => (await browser.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--brand'))).trim().toLowerCase();
    const start = await theme();
    expect(await brand()).toBe(brandOf[start]);
    await screen.getByRole('button', start === 'dark' ? 'Usar tema claro' : 'Usar tema escuro', { exact: true }).tap();
    const next = start === 'dark' ? 'light' : 'dark';
    expect(await theme()).toBe(next);
    expect(await brand()).toBe(brandOf[next]);
    const contrast = await browser.evaluate(renderedContrast);
    expect(contrast.brand).toBeGreaterThanOrEqual(4.5); expect(contrast.ink).toBeGreaterThanOrEqual(4.5);
    await screen.getByRole('button', /^Conta de /).tap();
    await expect(screen.getByRole('menuitemradio')).toHaveCount(0);
    await expect(screen.getByText('Cor do Lume')).toHaveCount(0);
    await browser.keyboard.press('Escape');
    await browser.setViewport({ width: 390, height: 900 });
    await screen.getByRole('button', 'Abrir o canvas do escritório').tap();
    await screen.getByRole('button', /^Mais opções(?:,|$)/).tap();
    await expect(screen.getByRole('radio')).toHaveCount(0);
    expect(await browser.evaluate(overflowsHorizontally)).toBe(false);
  });
});
