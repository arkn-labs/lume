import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const COLORS = [
  'background', 'foreground', 'canvas', 'pane', 'panel', 'card', 'card-foreground', 'popover', 'popover-foreground',
  'brand', 'brand-foreground', 'brand-ink', 'brand-soft', 'primary', 'primary-foreground', 'secondary',
  'secondary-foreground', 'muted', 'muted-foreground', 'subtle-foreground', 'accent', 'selected', 'destructive',
  'border-strong', 'line', 'border', 'input', 'ring', 'overlay',
];
const RADII = ['sm', 'md', 'lg', 'xl', '3xl'];

const css = (await readFile(resolve(import.meta.dirname, '../../../apps/web/src/app/globals.css'), 'utf8')).replace(/\r\n/g, '\n');
const target = resolve(import.meta.dirname, '../src/tokens.ts');

function block(selector: RegExp) {
  const start = css.search(selector);
  if (start < 0) throw new Error(`Bloco ${selector} não encontrado em globals.css.`);
  const open = css.indexOf('{', start);
  return css.slice(open + 1, css.indexOf('\n}', open));
}

function value(source: string, name: string) {
  const match = source.match(new RegExp(`^\\s*--${name}:\\s*([^;]+);`, 'm'));
  if (!match) throw new Error(`Token --${name} não encontrado em globals.css.`);
  return match[1].trim();
}

/** React Native takes the comma form of rgb(); the web's CSS uses the slash form. */
function nativeColor(raw: string) {
  const rgb = raw.match(/^rgb\((\d+) (\d+) (\d+) \/ (\.?\d+)\)$/);
  if (rgb) return `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${Number(rgb[4])})`;
  if (/^#[0-9a-f]{6}$/i.test(raw)) return raw;
  throw new Error(`Cor sem conversão para o app: ${raw}.`);
}

const camel = (name: string) => name.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase());
const palette = (source: string) => Object.fromEntries(COLORS.map(name => [camel(name), nativeColor(value(source, name))]));
const radiusPx = (raw: string) => {
  const px = raw.match(/^(\d+)px$/);
  if (!px) throw new Error(`Raio sem conversão para o app: ${raw}.`);
  return Number(px[1]);
};

const theme = block(/^@theme inline/m) + block(/@theme inline(?![\s\S]*@theme inline)/);
const tokens = {
  colors: { light: palette(block(/^:root,/m)), dark: palette(block(/^\.dark \{/m)) },
  radii: Object.fromEntries(RADII.map(name => [camel(name) === '3xl' ? 'xxxl' : name, radiusPx(value(theme, `radius-${name}`))])),
};

const output = `// Gerado por scripts/generate.ts a partir de apps/web/src/app/globals.css. Não edite.
export const tokens = ${JSON.stringify(tokens, null, 2)} as const;

export type ColorScheme = keyof typeof tokens.colors;
export type ColorToken = keyof typeof tokens.colors.light;
`;

if (process.argv.includes('--check')) {
  if ((await readFile(target, 'utf8')).replace(/\r\n/g, '\n') !== output) throw new Error('Execute pnpm --filter @k5/design-tokens generate para atualizar os tokens.');
} else {
  await writeFile(target, output);
}
