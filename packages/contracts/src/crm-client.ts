import { z } from 'zod';

const id = z.string().min(1).max(64);

export const legalAreas = [
  'administrativo',
  'agrario',
  'ambiental',
  'bancario',
  'civel',
  'constitucional',
  'consumidor',
  'contratual',
  'criminal',
  'digital',
  'eleitoral',
  'empresarial',
  'esportivo',
  'familia',
  'imobiliario',
  'internacional',
  'maritimo',
  'medico',
  'militar',
  'previdenciario',
  'propriedade_intelectual',
  'recuperacao_judicial',
  'securitario',
  'societario',
  'sucessorio',
  'trabalhista',
  'tributario',
  'urbanistico',
] as const;
export type LegalArea = (typeof legalAreas)[number];
export const legalAreaLabels: Record<LegalArea, string> = {
  administrativo: 'Administrativo',
  agrario: 'Agrário',
  ambiental: 'Ambiental',
  bancario: 'Bancário',
  civel: 'Cível',
  constitucional: 'Constitucional',
  consumidor: 'Consumidor',
  contratual: 'Contratual',
  criminal: 'Criminal',
  digital: 'Digital',
  eleitoral: 'Eleitoral',
  empresarial: 'Empresarial',
  esportivo: 'Esportivo',
  familia: 'Família',
  imobiliario: 'Imobiliário',
  internacional: 'Internacional',
  maritimo: 'Marítimo',
  medico: 'Médico e da saúde',
  militar: 'Militar',
  previdenciario: 'Previdenciário',
  propriedade_intelectual: 'Propriedade intelectual',
  recuperacao_judicial: 'Recuperação judicial e falências',
  securitario: 'Securitário',
  societario: 'Societário',
  sucessorio: 'Sucessório',
  trabalhista: 'Trabalhista',
  tributario: 'Tributário',
  urbanistico: 'Urbanístico',
};
export const brazilianStates = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'] as const;

const optionalText = (max: number) => z.string().trim().max(max).nullable().default(null);

/** A client of the office's CRM as the web's form, the app's and the Lume's tools write it. */
export const clientFields = {
  name: z.string().trim().min(2).max(180),
  email: z.union([z.email().max(200), z.literal('')]).nullable().default(null),
  phone: z.string().trim().max(40).nullable().default(null),
  notes: z.string().trim().max(8000).default(''),
  stage: z.enum(['prospect', 'active', 'archived']).default('prospect'),
  caseIds: z.array(id).max(100).default([]),
  addressLine: optionalText(240),
  city: optionalText(120),
  state: z.enum(brazilianStates).nullable().default(null),
  postalCode: z.string().trim().regex(/^\d{5}-?\d{3}$/, 'Informe o CEP com 8 dígitos.').nullable().default(null),
  legalAreas: z.array(z.enum(legalAreas)).max(legalAreas.length).default([]),
};
export const clientData = z.object(clientFields);
export const crmClientDto = z.object({ ...clientFields, id, version: z.number(), createdAt: z.string(), updatedAt: z.string() });
export type CrmClient = z.output<typeof crmClientDto>;
export type ClientStage = CrmClient['stage'];

/** The relationship in the words of the web's rows and its "Relacionamento" filter. */
export const stageLabels = { prospect: 'Potencial cliente', active: 'Cliente ativo', archived: 'Arquivado' } as const satisfies Record<ClientStage, string>;
