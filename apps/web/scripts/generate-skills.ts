import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const root = resolve('../../docs/skills');
const output = 'src/lib/skills/content.json';

type Skill = { id: string; label: string; description: string; content: string };

function parse(name: string, raw: string): Skill {
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(raw.replace(/\r\n/g, '\n'));
  if (!match) throw new Error(`${name}: falta o cabeçalho entre ---.`);
  const fields = Object.fromEntries(match[1]!.split('\n').map(line => {
    const index = line.indexOf(':');
    return [line.slice(0, index).trim(), line.slice(index + 1).trim()];
  }));
  const { id, label, description } = fields as Record<string, string | undefined>;
  if (!id || `${id}.md` !== name) throw new Error(`${name}: o id precisa ser o nome do arquivo.`);
  if (!label || label.length > 80) throw new Error(`${name}: dê um label de até 80 caracteres.`);
  if (!description) throw new Error(`${name}: falta a descrição.`);
  const content = match[2]!.trim();
  if (!content) throw new Error(`${name}: a skill está vazia.`);
  return { id, label, description, content };
}

const names = (await readdir(root)).filter(name => name.endsWith('.md') && name !== 'README.md').sort();
const skills = await Promise.all(names.map(async name => parse(name, await readFile(join(root, name), 'utf8'))));
if (!skills.some(skill => skill.id === 'legal-core-rules')) throw new Error('Falta legal-core-rules.');

const version = createHash('sha256').update(JSON.stringify(skills)).digest('hex').slice(0, 20);
const compiled = `${JSON.stringify({ version, skills }, null, 2)}\n`;

if (process.argv.includes('--check')) {
  if ((await readFile(output, 'utf8')).replace(/\r\n/g, '\n') !== compiled) throw new Error('Execute pnpm skills:generate para atualizar as skills compiladas.');
} else {
  await writeFile(output, compiled);
}
console.log(JSON.stringify({ version, skills: skills.length }));
