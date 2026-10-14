import { createHash } from 'node:crypto';

export const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
type EventDate = { date: string | null; event: string; quote: string; sourceLabel: string };

function dateLabel(value: string): string | null | undefined {
  const full = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (full) {
    const day = Number(full[1]), month = Number(full[2]), year = Number(full[3]);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return undefined;
    return `${full[3]}-${full[2]}-${full[1]}`;
  }
  const partial = /^(?:(0[1-9]|1[0-2])\/)?(\d{4})(?: \(data parcial\))?$/.exec(value);
  if (partial) return partial[1] ? `${partial[2]}-${partial[1]}` : partial[2];
  return value === 'Data a confirmar' ? null : undefined;
}

export function chronologyDates(content: string) {
  const events = new Map<string, EventDate>();
  const duplicates = new Set<string>();
  let date: string | null | undefined, event = '';
  const lines = content.split('\n');
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].trim();
    if (line.startsWith('## ')) { date = dateLabel(line.slice(3)); event = ''; }
    else if (line.startsWith('> ') && date !== undefined) {
      const quote = line.slice(2).trim();
      const source = lines.slice(index + 1, index + 4).find(value => value.trim().startsWith('Fonte: '));
      if (!source || !quote || !event) continue;
      const sourceLabel = source.trim().slice(7), key = digest({ quote, sourceLabel });
      if (events.has(key)) { duplicates.add(key); continue; }
      events.set(key, { date, event, quote, sourceLabel });
    } else if (line && !line.startsWith('Fonte: ') && !line.startsWith('#')) event = line;
  }
  for (const key of duplicates) events.delete(key);
  return events;
}

export function chronologyChanges(before: string, after: string) {
  const old = chronologyDates(before);
  return [...chronologyDates(after)].flatMap(([quoteDigest, next]) => {
    const previous = old.get(quoteDigest);
    return previous && previous.date !== next.date && previous.event === next.event
      ? [{ quoteDigest, input: { event: next.event, quote: next.quote, sourceLabel: next.sourceLabel }, observed: { before: previous.date, after: next.date } }]
      : [];
  });
}
