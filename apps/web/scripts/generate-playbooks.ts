import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const AREAS = ['privacidade', 'trabalhista', 'contratos', 'contencioso', 'consumidor'] as const;
const root = resolve('../../docs/playbooks');
const out = 'src/lib/playbooks';

type Playbook = { id: string; area: (typeof AREAS)[number]; label: string; description: string; content: string };

function parse(file: string, raw: string): Playbook {
  const text = raw.replace(/\r\n/g, '\n');
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
  if (!match) throw new Error(`${file}: falta o cabeçalho entre ---.`);
  const fields = Object.fromEntries(match[1]!.split('\n').map(line => {
    const index = line.indexOf(':');
    return [line.slice(0, index).trim(), line.slice(index + 1).trim()];
  }));
  const { id, area, label, description } = fields as Record<string, string | undefined>;
  if (!id || !/^[a-z][a-z0-9-]{2,48}$/.test(id)) throw new Error(`${file}: id inválido.`);
  if (`${id}.md` !== file.split('/').at(-1)) throw new Error(`${file}: o id precisa ser o nome do arquivo.`);
  if (!AREAS.includes(area as Playbook['area'])) throw new Error(`${file}: área desconhecida.`);
  if (!label || label.length > 80) throw new Error(`${file}: dê um label de até 80 caracteres.`);
  if (!description || description.length > 140) throw new Error(`${file}: dê uma descrição de até 140 caracteres.`);
  const content = match[2]!.trim();
  if (!content) throw new Error(`${file}: o playbook está vazio.`);
  if (Buffer.byteLength(content, 'utf8') > 24_000) throw new Error(`${file}: divida o playbook antes de publicar.`);
  return { id, area: area as Playbook['area'], label, description, content };
}

const playbooks: Playbook[] = [];
for (const area of AREAS) {
  for (const name of (await readdir(join(root, area))).filter(name => name.endsWith('.md')).sort()) {
    const file = `${area}/${name}`;
    const playbook = parse(file, await readFile(join(root, file), 'utf8'));
    if (playbook.area !== area) throw new Error(`${file}: a área do cabeçalho difere da pasta.`);
    if (playbooks.some(other => other.id === playbook.id)) throw new Error(`${file}: id repetido.`);
    playbooks.push(playbook);
  }
}
if (!playbooks.length) throw new Error('Nenhum playbook encontrado.');

const version = createHash('sha256').update(JSON.stringify(playbooks)).digest('hex').slice(0, 20);
const catalog = `${JSON.stringify({ version, playbooks: playbooks.map(({ id, area, label, description }) => ({ id, area, label, description })) }, null, 2)}\n`;
const content = `${JSON.stringify({ version, playbooks }, null, 2)}\n`;

if (process.argv.includes('--check')) {
  const [currentCatalog, currentContent] = await Promise.all([readFile(`${out}/catalog.json`, 'utf8'), readFile(`${out}/content.json`, 'utf8')]);
  if (currentCatalog.replace(/\r\n/g, '\n') !== catalog || currentContent.replace(/\r\n/g, '\n') !== content) {
    throw new Error('Execute pnpm playbooks:generate para atualizar os playbooks compilados.');
  }
} else {
  await mkdir(out, { recursive: true });
  await writeFile(`${out}/catalog.json`, catalog);
  await writeFile(`${out}/content.json`, content);
}
console.log(JSON.stringify({ version, playbooks: playbooks.length }));
