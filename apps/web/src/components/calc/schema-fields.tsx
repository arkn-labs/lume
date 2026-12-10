'use client';

import { useState } from 'react';
import { z } from 'zod';
import { Field, controlClass } from '@/components/honorarios/fields';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { amountInput, parseAmount } from '@/components/honorarios/editor';

type Schema = z.core.JSONSchema.JSONSchema;
const labels: Record<string, string> = {
  advanced: 'Atualização avançada', generation: 'Geração de parcelas', contract: 'Contrato e encargos', expansion: 'Verbas e reflexos',
  kind: 'Modalidade', from: 'Início inclusivo', until: 'Fim exclusivo', index: 'Índice', interest: 'Juros', percent: 'Percentual (%)', description: 'Descrição', type: 'Tipo de encargo', basis: 'Fundamento e base conferidos', value: 'Valor do encargo', amountCents: 'Valor (R$)', dueOn: 'Vencimento', paidOn: 'Data do pagamento', installment: 'Parcela',
  correctionPeriods: 'Índices por período', interestPeriods: 'Juros por período', expenses: 'Despesas', charges: 'Multas e honorários adicionais',
  firstMonth: 'Primeira competência', lastMonth: 'Última competência', dueDay: 'Dia do vencimento', periods: 'Vigências', fromMonth: 'Primeira competência da vigência', untilMonth: 'Última competência da vigência', base: 'Base do título', incomeCents: 'Remuneração (R$)', floorCents: 'Piso (R$)', unemployed: 'Condição de desemprego', unemployedAmountCents: 'Valor no desemprego (R$)', minimumWages: 'Salários mínimos documentados', month: 'Competência', source: 'Endereço da fonte oficial', edition: 'Edição da fonte', thirteenth: '13º explícito', dueMonth: 'Mês de vencimento do 13º', amounts: 'Valores do 13º', year: 'Ano',
  contractStart: 'Início do contrato', baseCents: 'Base (R$)', firstAdjustment: 'Primeiro reajuste', intervalMonths: 'Intervalo do reajuste em meses', adjustment: 'Reajuste contratual', negative: 'Variação negativa',
  number: 'Número do contrato', signedOn: 'Data da contratação', firstDueOn: 'Primeiro vencimento antes da carência', person: 'Tipo de pessoa', institution: 'Instituição', regime: 'Regime suportado', graceMonths: 'Carência em meses', graceInterest: 'Juros na carência', financedChargesCents: 'Encargos financiados contratados (R$)', alternativeFinancedChargesCents: 'Encargos financiados alternativos (R$)', monthlyChargeCents: 'Encargos mensais contratados (R$)', alternativeMonthlyChargeCents: 'Encargos mensais alternativos (R$)', payments: 'Pagamentos',
  components: 'Verbas adicionais', reflections: 'Reflexos explícitos', vacationDoublePeriods: 'Períodos de férias em dobro', hours: 'Horas conferidas', divisor: 'Divisor mensal', premiumPercent: 'Adicional (%)', salaryCents: 'Remuneração (R$)', periodEnd: 'Fim do período da verba', months: 'Quantidade de meses', variableCents: 'Remuneração variável (R$)', workDays: 'Dias trabalhados', restDays: 'Dias de descanso', component: 'Número da verba', fraction: 'Fração de incidência',
};
const options: Record<string, string> = {
  none: 'Sem incidência', monthly: 'Mensal simples', legal: 'Taxa Legal desde 30/08/2024', ipca: 'IPCA · BCB', inpc: 'INPC · BCB', fixed: 'Valor fixo', income: 'Percentual da remuneração', 'minimum-wage': 'Percentual do salário mínimo', explicit: 'Valores expressos no título', percent: 'Percentual', fine: 'Multa', fee: 'Honorários', principal: 'Principal corrigido remanescente', 'principal-interest': 'Principal e juros remanescentes', balance: 'Saldo com multa e despesas', index: 'Índice acumulado', apply: 'Aplicar a variação negativa', 'floor-zero': 'Limitar variação a zero', 'monthly-fixed': 'Mensal fixo, Price ou SAC', capitalize: 'Capitalizar',
  overtime: 'Horas extras', 'on-call': 'Sobreaviso', night: 'Adicional noturno', 'intra-interval': 'Intervalo intrajornada', 'inter-interval': 'Intervalo interjornada', insalubrity: 'Insalubridade', danger: 'Periculosidade', dsr: 'DSR', art467: 'Multa do art. 467', art477: 'Multa do art. 477', family: 'Salário-família', food: 'Alimentação', transport: 'Transporte', unemployment: 'Seguro-desemprego', commissions: 'Comissões', other: 'Diversos', thirteenth: '13º', vacation: 'Férias', notice: 'Aviso', fgts: 'FGTS',
};
export function registerCalcLabels(names: Record<string, string>, choices: Record<string, string>) { Object.assign(labels, names); Object.assign(options, choices); }
const record = (value: unknown): Record<string, unknown> => z.record(z.string(), z.unknown()).safeParse(value).data ?? {};
function branches(schema: Schema) { return schema.oneOf ?? schema.anyOf; }
export function emptyValue(schema: Schema): unknown {
  if (schema.default !== undefined) return schema.default;
  if (schema.const !== undefined) return schema.const;
  if (schema.enum) return schema.enum[0];
  const variants = branches(schema);
  if (variants) return variants.some(variant => variant.type === 'null') ? null : emptyValue(variants[0]);
  if (schema.type === 'object') return Object.fromEntries(Object.entries(schema.properties ?? {}).filter(([key]) => schema.required?.includes(key)).map(([key, property]) => [key, typeof property === 'boolean' ? undefined : emptyValue(property)]));
  if (schema.type === 'array') return Array.from({ length: schema.minItems ?? 0 }, () => typeof schema.items === 'object' && !Array.isArray(schema.items) ? emptyValue(schema.items) : undefined);
  if (schema.type === 'number' || schema.type === 'integer') return schema.minimum ?? 0;
  if (schema.type === 'boolean') return false;
  return '';
}
export function SchemaFields({ schema, value, onChange, path = '', label = '', errors = {} }: { schema: Schema; value: unknown; onChange: (value: unknown) => void; path?: string; label?: string; errors?: Record<string, string> }) {
  const error = errors[path];
  const variants = branches(schema);
  if (variants) {
    const nullable = variants.find(variant => variant.type === 'null');
    const present = variants.find(variant => variant.type !== 'null');
    if (nullable && present && variants.length === 2) return <div className="grid gap-2"><label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={value !== null && value !== undefined} onChange={event => onChange(event.target.checked ? emptyValue(present) : null)} />Informar {label.toLowerCase()}</label>{value !== null && value !== undefined && <SchemaFields schema={present} value={value} label={label} path={path} errors={errors} onChange={onChange} />}</div>;
    const selected = variants.findIndex(variant => {
      const discriminator = variant.properties?.kind;
      const kind = record(value).kind;
      return typeof discriminator === 'object' && (discriminator.const === kind || discriminator.enum?.includes(typeof kind === 'string' ? kind : null));
    });
    const active = variants[Math.max(0, selected)];
    return <div className="grid min-w-0 gap-4"><Field label={`${label} modalidade`}>{id => <select id={id} className={controlClass} value={Math.max(0, selected)} onChange={event => onChange(emptyValue(variants[Number(event.target.value)]))}>{variants.map((variant, i) => {
      const kind = variant.properties?.kind; const name = typeof kind === 'object' ? String(kind.const ?? kind.enum?.[0] ?? i) : String(i);
      return <option key={i} value={i}>{options[name] ?? name}</option>;
    })}</select>}</Field><SchemaFields schema={active} value={value} onChange={onChange} path={path} label={label} errors={errors} /></div>;
  }
  if (schema.type === 'object') {
    const current = record(value);
    return <div className="grid min-w-0 gap-4 sm:grid-cols-2">{path && error && <div className="sm:col-span-2"><FieldError message={error} /></div>}{Object.entries(schema.properties ?? {}).filter(([key, property]) => key !== 'kind' && typeof property === 'object').map(([key, property]) => {
      if (typeof property !== 'object') return null;
      const childPath = path ? `${path}.${key}` : key;
      const name = labels[key] ?? property.title ?? 'Informação';
      const optional = !schema.required?.includes(key);
      const childLabel = label ? `${label}: ${name}` : name;
      return <div key={key} className={`grid min-w-0 gap-2 ${property.type === 'array' || property.type === 'object' || branches(property) ? 'sm:col-span-2' : ''}`}>
        {optional && <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={current[key] !== undefined} onChange={event => onChange({ ...current, [key]: event.target.checked ? emptyValue(property) : undefined })} />Informar {name.toLowerCase()}</label>}
        {(!optional || current[key] !== undefined) && <SchemaFields schema={property} value={current[key]} path={childPath} label={childLabel} errors={errors} onChange={next => onChange({ ...current, [key]: next })} />}
      </div>;
    })}</div>;
  }
  if (schema.type === 'array' && typeof schema.items === 'object' && !Array.isArray(schema.items)) {
    const current = Array.isArray(value) ? value : [];
    const itemSchema = schema.items;
    return <fieldset className="grid min-w-0 gap-4"><legend className="mb-3 text-[15px] font-medium">{label}</legend>
      {current.length === 0 && <p className="text-sm text-muted-foreground">Nenhum item informado.</p>}
      {current.map((item, i) => <div key={i} className="grid min-w-0 gap-3 border-l border-border pl-4"><SchemaFields schema={itemSchema} value={item} path={`${path}.${i}`} label={`${label} ${i + 1}`} errors={errors} onChange={next => onChange(current.map((old, j) => j === i ? next : old))} /><Button type="button" variant="ghost" className="justify-self-start" disabled={current.length <= (schema.minItems ?? 0)} onClick={() => onChange(current.filter((_, j) => j !== i))}>Remover {label.toLowerCase()} {i + 1}</Button></div>)}
      <Button type="button" variant="outline" className="justify-self-start" disabled={current.length >= (schema.maxItems ?? 240)} onClick={() => onChange([...current, emptyValue(itemSchema)])}>Adicionar {label.toLowerCase()}</Button><FieldError message={error} />
    </fieldset>;
  }
  if (schema.const !== undefined) return <p className="text-sm text-muted-foreground">{label}: {options[String(schema.const)] ?? String(schema.const)}</p>;
  if (schema.type === 'boolean') return <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={value === true} onChange={event => onChange(event.target.checked)} />{label}<FieldError message={error} /></label>;
  if (schema.enum) return <Field label={label}>{id => <><select id={id} className={controlClass} aria-invalid={Boolean(error)} value={String(value ?? schema.enum?.[0] ?? '')} onChange={event => onChange(event.target.value)}>{schema.enum?.map(option => <option key={String(option)} value={String(option)}>{options[String(option)] ?? String(option)}</option>)}</select><FieldError message={error} /></>}</Field>;
  const money = /Cents$/.test(path);
  const numeric = schema.type === 'number' || schema.type === 'integer';
  if (money) return <Field label={label}>{id => <><MoneyInput id={id} value={value} invalid={Boolean(error)} describedBy={error ? `${id}-error` : undefined} onChange={onChange} /><FieldError id={`${id}-error`} message={error} /></>}</Field>;
  const displayed = typeof value === 'string' || typeof value === 'number' ? value : '';
  const change = (text: string) => onChange(numeric ? text === '' ? '' : Number(text) : schema.format === 'date' || schema.format === 'uri' ? text : schema.pattern?.includes('\\d') && !/Month|month/.test(path) ? text.replace(',', '.') : text);
  return <Field label={label}>{id => <>{(schema.maxLength ?? 0) > 500 ? <Textarea id={id} value={String(displayed)} aria-invalid={Boolean(error)} onChange={event => change(event.target.value)} /> : <Input id={id} className="max-md:h-11" type={schema.format === 'date' ? 'date' : /Month$|\.month$/.test(path) ? 'month' : numeric ? 'number' : 'text'} inputMode={numeric || schema.pattern?.includes('\\d') ? 'decimal' : undefined} min={schema.minimum} max={schema.maximum} step={schema.type === 'integer' ? '1' : 'any'} value={displayed} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} onChange={event => change(event.target.value)} />}<FieldError id={`${id}-error`} message={error} /></>}</Field>;
}
const moneyValue = (text: string): number | string => /^0([,.]0{1,2})?$/.test(text.trim()) ? 0 : parseAmount(text) ?? text;
const moneyText = (value: unknown) => typeof value === 'number' ? amountInput(value) : typeof value === 'string' ? value : '';
/**
 * A value in reais keeps what was typed while it is typed: writing it back from the cents on every
 * key turned "1" into "1,00" and the next digit into "1,000". It takes the two decimals on leaving the field.
 */
function MoneyInput({ id, value, invalid, describedBy, onChange }: { id: string; value: unknown; invalid: boolean; describedBy?: string; onChange: (value: unknown) => void }) {
  const [text, setText] = useState(() => moneyText(value));
  const [seen, setSeen] = useState(value);
  // A value set from outside (a restored draft, a suggestion applied) replaces the text.
  if (value !== seen) { setSeen(value); if (moneyValue(text) !== value) setText(moneyText(value)); }
  return <Input id={id} className="max-md:h-11" inputMode="decimal" placeholder="0,00" value={text} aria-invalid={invalid} aria-describedby={describedBy}
    onChange={event => { setText(event.target.value); onChange(moneyValue(event.target.value)); }}
    onBlur={() => { if (typeof value === 'number') setText(amountInput(value)); }} />;
}
function FieldError({ message, id }: { message?: string; id?: string }) { return message ? <p id={id} role="alert" className="text-xs text-destructive">{message}</p> : null; }
