import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from '../../apps/web/node_modules/react/index.js';
import { Document, Page, View, serialize } from '../../apps/web/node_modules/@formepdf/react/dist/index.js';
import { renderSerializedDoc } from '../../apps/web/node_modules/@formepdf/core/dist/index.js';
import { Heading } from '../../apps/web/src/components/pdf/heading/heading';
import { Text } from '../../apps/web/src/components/pdf/text/text';
import { PdfcnThemeProvider } from '../../apps/web/src/components/pdf/theme-provider';
import { professionalTheme } from '../../apps/web/src/lib/pdf-themes/professional';

type Item = { title: string; body: string; useCase: string };
type Slide = { kind?: 'cover'; section: string; title: string; lead: string; items: Item[]; note: string };
const base = dirname(fileURLToPath(import.meta.url));
const output = resolve(base, '../../output/pdf');
const slides: Slide[] = JSON.parse(readFileSync(resolve(base, 'conteudo.json'), 'utf8'));
const featureCount = slides.reduce((count, slide) => count + slide.items.length, 0);
const h = React.createElement;
const theme = {
  ...professionalTheme,
  typography: {
    ...professionalTheme.typography,
    body: { ...professionalTheme.typography.body, fontFamily: 'Lora' },
    heading: { ...professionalTheme.typography.heading, fontFamily: 'Lora' },
  },
};
const c = theme.colors;
const secondary = '#52525b';
const box = (x: number, y: number, width: number, children: React.ReactNode, extra = {}) => h(View, { style: { position: 'absolute', left: x, top: y, width, ...extra } }, children);
const text = (content: string, size = 13, color = c.foreground, extra = {}) => h(Text, { noMargin: true, style: { fontSize: size, color, lineHeight: 1.35, ...extra } }, content);
const head = (content: string, size = 30, color = c.foreground) => h(Heading, { level: 1, noMargin: true, style: { fontSize: size, color, lineHeight: 1.14 } }, content);
const line = (x: number, y: number, width: number, color = c.border) => box(x, y, width, null, { borderBottomWidth: 1, borderColor: color });

function slidePage(s: Slide, index: number) {
  const content: React.ReactNode[] = [
    box(0, 0, 960, null, { height: 540, backgroundColor: c.background }),
    box(48, 25, 120, head('lume', 24)),
    box(460, 33, 452, text(s.section, 9, secondary, { textAlign: 'right', letterSpacing: .6 })),
    line(48, 65, 864),
    box(48, 513, 750, text('LUME  /  MAPA DE FUNCIONALIDADES  /  OUTUBRO 2026', 8, c.mutedForeground, { letterSpacing: .5 })),
    box(840, 511, 72, text(`${String(index + 1).padStart(2, '0')} / ${slides.length}`, 9, secondary, { textAlign: 'right' })),
  ];
  if (s.kind === 'cover') {
    content.push(box(48, 111, 560, head(s.title, 49)));
    content.push(box(50, 256, 505, text(s.lead, 20, secondary)));
    content.push(box(50, 354, 500, text(`${featureCount} recursos descritos em ${slides.length - 1} páginas de consulta. Cada recurso mostra o que faz e um exemplo de uso.`, 16, secondary)));
    content.push(box(638, 107, 274, null, { height: 300, backgroundColor: c.primary }));
    content.push(box(662, 134, 225, [
      text('Cálculos jurídicos', 16, c.background),
      h(View, { style: { marginTop: 14, marginBottom: 8 } }, head('16', 74, c.background)),
      text('tipos de cálculo', 18, c.background),
      h(View, { style: { marginTop: 24 } }, text('Preparação, cenários e memórias. Um caso de uso para cada tipo.', 14, '#d4d4d8')),
    ]));
    content.push(box(50, 462, 850, text(s.note, 10, secondary)));
  } else {
    content.push(box(48, 94, 864, head(s.title)));
    content.push(box(50, 145, 852, text(s.lead, 14, secondary)));
    s.items.forEach((item, i) => {
      const x = 50 + (i % 2) * 444;
      const y = 204 + Math.floor(i / 2) * 139;
      content.push(line(x, y - 12, 410));
      content.push(box(x, y, 410, [
        text(item.title, 16, c.foreground, { fontWeight: 700 }),
        h(View, { style: { marginTop: 7 } }, text(item.body, 12.5, secondary)),
        h(View, { style: { marginTop: 9, marginBottom: 3 } }, text('Caso de uso', 9, c.accent, { fontWeight: 700 })),
        text(item.useCase, 12, c.foreground, { fontStyle: 'italic' }),
      ]));
    });
    if (s.note) content.push(box(50, 488, 852, text(s.note, 8.5, secondary, { lineHeight: 1.2 })));
  }
  return h(Page, { key: index, size: { width: 960, height: 540 }, margin: 0 }, ...content);
}

const escape = (v: string) => v.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll('\n', '<br>');
const fontCss = [
  ['Lora-Regular.ttf', 400, 'normal'],
  ['Lora-Bold.ttf', 700, 'normal'],
  ['Lora-Italic.ttf', 400, 'italic'],
].map(([filename, weight, style]) => `@font-face{font-family:Lora;font-weight:${weight};font-style:${style};src:url(data:font/ttf;base64,${readFileSync(resolve(base, 'fonts', String(filename))).toString('base64')}) format('truetype');font-display:block}`).join('\n');
const sections = slides.map((s, i) => `<section class="slide ${s.kind || ''}" ${i ? 'hidden' : ''}><header><b>lume</b><span>${escape(s.section)}</span></header><main><h1>${escape(s.title)}</h1><p class="lead">${escape(s.lead)}</p>${s.kind === 'cover' ? `<div class="cover-detail"><p>${featureCount} recursos descritos em ${slides.length - 1} páginas de consulta. Cada recurso mostra o que faz e um exemplo de uso.</p><div class="calc"><span>Cálculos jurídicos</span><strong>16</strong><span>tipos de cálculo</span><p>Preparação, cenários e memórias. Um caso de uso para cada tipo.</p></div></div>` : `<div class="items">${s.items.map(v => `<article><h2>${escape(v.title)}</h2><p>${escape(v.body)}</p><p class="case-label">Caso de uso</p><p class="case">${escape(v.useCase)}</p></article>`).join('')}</div>`}</main>${s.note ? `<aside>${escape(s.note)}</aside>` : ''}<footer><span>LUME / MAPA DE FUNCIONALIDADES / OUTUBRO 2026</span><span>${String(i + 1).padStart(2, '0')} / ${slides.length}</span></footer></section>`).join('');
const license = readFileSync(resolve(base, 'fonts/OFL.txt'), 'utf8').replaceAll('--', '- -');
const html = `<!DOCTYPE html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Lume | Mapa de funcionalidades</title><!-- Lora font license: ${license} --><style>
${fontCss}
*{box-sizing:border-box}body{margin:0;font-family:Lora,serif;color:#18181b}button,select{font:inherit}.slide{background:#fff;color:#18181b;padding:27px 38px 22px;min-height:610px}.slide[hidden]{display:none}header{display:flex;justify-content:space-between;gap:20px;align-items:center;border-bottom:1px solid #e4e4e7;padding-bottom:15px}header b{font-size:25px}header span{font-size:9px;letter-spacing:.5px;text-align:right}h1{font-size:32px;line-height:1.16;letter-spacing:-.5px;margin:28px 0 13px}.lead{font-size:14px;line-height:1.5;color:#52525b;margin:0}.items{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:26px 30px;margin-top:30px}article{border-top:1px solid #e4e4e7;padding-top:13px}article h2{font-size:16px;line-height:1.3;margin:0 0 8px}article p{font-size:12.5px;line-height:1.5;color:#52525b;margin:0}article .case-label{font-size:10px;color:#2563eb;font-weight:700;margin:12px 0 4px}article .case{font-size:12px;font-style:italic;color:#18181b}aside{font-size:9px;line-height:1.5;margin-top:29px;color:#52525b}footer{display:flex;justify-content:space-between;gap:12px;font-size:7px;letter-spacing:.4px;margin-top:22px;color:#71717a}.cover h1{font-size:46px;margin-top:40px}.cover .lead{font-size:18px}.cover-detail{display:grid;grid-template-columns:1.1fr 1fr;gap:50px;align-items:center;margin-top:30px}.cover-detail>p{font-size:15px;line-height:1.6;color:#52525b}.calc{background:#18181b;color:white;padding:24px}.calc>span{display:block;font-size:15px}.calc strong{display:block;font-size:68px;line-height:1.3}.calc p{font-size:12px;line-height:1.6;color:#d4d4d8;margin-bottom:0}.controls{display:flex;gap:10px;align-items:center;padding:13px 0;color:var(--foreground,#18181b)}button,select{background:var(--card,#f4f4f5);color:inherit;border:1px solid var(--border,#e4e4e7);padding:9px 12px;border-radius:5px}select{flex:1;min-width:0;font-size:12px}button{cursor:pointer}button:focus-visible,select:focus-visible{outline:2px solid #3b82f6;outline-offset:3px}@media(max-width:600px){.slide{padding:22px;min-height:0}h1{font-size:27px}.cover h1{font-size:35px}.cover .lead{font-size:16px}.items{grid-template-columns:1fr;gap:24px}.cover-detail{grid-template-columns:1fr;gap:15px}.calc strong{font-size:58px}article h2{font-size:17px}article p,article .case{font-size:14px}article .case-label{font-size:11px}header span{font-size:8px}footer{font-size:7px}.controls{gap:5px}button{padding:8px}}@media print{.controls{display:none}.slide[hidden]{display:block}.slide{break-after:page;page-break-after:always}body{-webkit-print-color-adjust:exact;print-color-adjust:exact}@page{size:landscape;margin:0}}
</style><body>${sections}<nav class="controls" aria-label="Navegação do mapa"><button id="prev" aria-label="Página anterior">←</button><select id="choose" aria-label="Escolher página">${slides.map((s, i) => `<option value="${i}">${i + 1}. ${escape(s.title.replaceAll('\n', ' '))}</option>`).join('')}</select><button id="next" aria-label="Próxima página">→</button></nav><script>const pages=[...document.querySelectorAll('.slide')],choose=document.querySelector('#choose');let current=0;function show(n){current=Math.max(0,Math.min(pages.length-1,n));pages.forEach((p,i)=>p.hidden=i!==current);choose.value=current;document.querySelector('#prev').disabled=current===0;document.querySelector('#next').disabled=current===pages.length-1}document.querySelector('#prev').onclick=()=>show(current-1);document.querySelector('#next').onclick=()=>show(current+1);choose.onchange=()=>show(Number(choose.value));document.addEventListener('keydown',e=>{if(e.target.tagName==='SELECT')return;if(e.key==='ArrowRight')show(current+1);if(e.key==='ArrowLeft')show(current-1)});show(0);</script></body></html>`;

const markdown = [
  '# Lume | Mapa de funcionalidades',
  `Recursos do escritório, com explicações e casos de uso. Revisão de outubro de 2026. São ${featureCount} recursos em ${slides.length - 1} grupos.`,
  'Os exemplos são ilustrativos. A disponibilidade de serviços conectados depende das permissões e das integrações habilitadas. O advogado confere os dados e os resultados antes do uso.',
  ...slides.slice(1).flatMap((s, i) => [
    `## ${i + 1}. ${s.title}`, s.lead,
    ...s.items.flatMap(item => [`### ${item.title}`, item.body, `Caso de uso: ${item.useCase}`]),
    ...(s.note ? [s.note] : []),
  ]),
].join('\n\n') + '\n';

async function main() {
  mkdirSync(output, { recursive: true });
  if (slides.some(s => s.kind !== 'cover' && (!s.items.length || s.items.length > 4 || s.items.some(i => !i.useCase)))) throw new Error('Cada recurso deve ter um caso de uso; cada página aceita até quatro recursos.');
  const document = h(PdfcnThemeProvider, { theme }, h(Document, { title: 'Lume | Mapa de funcionalidades e casos de uso', author: 'Lume', subject: 'Recursos do escritório com exemplos de uso', lang: 'pt-BR', fonts: [
    { family: 'Lora', src: resolve(base, 'fonts/Lora-Regular.ttf'), fontWeight: 400 },
    { family: 'Lora', src: resolve(base, 'fonts/Lora-Bold.ttf'), fontWeight: 700 },
    { family: 'Lora', src: resolve(base, 'fonts/Lora-Italic.ttf'), fontWeight: 400, fontStyle: 'italic' },
  ] }, ...slides.map(slidePage)));
  const pdf = await renderSerializedDoc(serialize(document));
  writeFileSync(resolve(output, 'Lume-Apresentacao-Comercial.pdf'), pdf);
  writeFileSync(resolve(output, 'Lume-Apresentacao-Comercial.html'), html);
  writeFileSync(resolve(base, 'mapa-comercial.md'), markdown);
  console.log(JSON.stringify({ pages: slides.length, features: featureCount, bytes: pdf.length, theme: theme.name, font: 'Lora', output }));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
