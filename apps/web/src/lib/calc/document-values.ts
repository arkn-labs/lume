import { z } from 'zod';
import { D, cents } from './math';

type Schema = z.core.JSONSchema.JSONSchema;
export function documentValue(value: unknown, path: string, schema: Schema): unknown {
  if (path.endsWith('Cents')) {
    const text = z.string().parse(value).trim().replace(/^R\$\s*/, '');
    if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(text)) throw new Error('Valor monetário documental incompleto.');
    return cents(new D(text.replaceAll('.', '').replace(',', '.')).times(100));
  }
  const variants = schema.oneOf ?? schema.anyOf;
  if (variants) {
    const kind = value && typeof value === 'object' ? (value as Record<string, unknown>).kind : undefined;
    const discriminated = variants.some(variant => variant.properties?.kind);
    const selected = variants.find(variant => { const discriminator = variant.properties?.kind; return typeof discriminator === 'object' && (discriminator.const === kind || discriminator.enum?.includes(typeof kind === 'string' ? kind : null)); }) ?? (discriminated ? undefined : variants.find(variant => variant.type !== 'null'));
    if (!selected) throw new Error('Modalidade documental fora do esquema suportado.');
    return documentValue(value, path, selected);
  }
  if (schema.type === 'object') {
    const data = z.record(z.string(), z.unknown()).parse(value);
    return Object.fromEntries(Object.entries(data).flatMap(([key, item]) => { const child = schema.properties?.[key]; return typeof child === 'object' ? [[key, documentValue(item, `${path}.${key}`, child)]] : []; }));
  }
  if (schema.type === 'array' && typeof schema.items === 'object' && !Array.isArray(schema.items)) {
    const items = schema.items;
    return z.array(z.unknown()).parse(value).map((item, i) => documentValue(item, `${path}.${i}`, items));
  }
  return value;
}
