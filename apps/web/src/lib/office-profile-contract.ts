import { z } from 'zod';
import { legalAreas, legalAreaLabels } from '@/lib/capabilities/agenda';

export { legalAreas, legalAreaLabels };
export type LegalArea = (typeof legalAreas)[number];

export const WRITING_TONES = [
  'formal_tradicional',
  'direto_objetivo',
  'tecnico_enxuto',
  'consultivo_acessivel',
] as const;
export type WritingTone = (typeof WRITING_TONES)[number];

export const writingToneMeta: Record<WritingTone, { label: string; detail: string; promptDirective: string }> = {
  formal_tradicional: {
    label: 'Formal tradicional',
    detail: 'Vocabulário jurídico clássico, tratamento solene e estrutura forense convencional.',
    promptDirective: 'Adote tom formal forense tradicional, com vocabulário jurídico clássico e tratamento solene ao juízo.',
  },
  direto_objetivo: {
    label: 'Direto e objetivo',
    detail: 'Frases curtas, argumentos claros logo no início e sem rodeios desnecessários.',
    promptDirective: 'Adote tom direto e objetivo, com frases claras, parágrafos concisos e foco imediato na tese e nos pedidos.',
  },
  tecnico_enxuto: {
    label: 'Técnico enxuto',
    detail: 'Precisão dogmática e terminologia rigorosa, evitando prolixidade e latinismos excessivos.',
    promptDirective: 'Adote tom técnico rigoroso e enxuto, com precisão dogmática e sem prolixidade ou latinismos excessivos.',
  },
  consultivo_acessivel: {
    label: 'Consultivo acessível',
    detail: 'Linguagem clara e acolhedora para clientes e executivos, traduzindo termos técnicos.',
    promptDirective: 'Adote tom consultivo e acessível, mantendo rigor jurídico com linguagem clara e compreensível para o cliente.',
  },
};

export const HEADER_VARIANTS = ['logo-left', 'two-column', 'simple', 'minimal'] as const;
export type OfficeHeaderVariant = (typeof HEADER_VARIANTS)[number];

export const officeLogoTypes = ['image/png', 'image/jpeg', 'image/webp'] as const;
export type OfficeLogoType = (typeof officeLogoTypes)[number];
export const officeLogoMaxBytes = 512 * 1024;

/** The office's own stationery as a full A4 page image; exported PDFs are written over it. */
export const officeLetterheadTypes = ['image/png', 'image/jpeg'] as const;
export type OfficeLetterheadType = (typeof officeLetterheadTypes)[number];
export const officeLetterheadMaxBytes = 2 * 1024 * 1024;
export const officeLetterheadUrl = (version: string | null) =>
  version ? `/api/office/letterhead?v=${encodeURIComponent(version)}` : null;
/** Where the text may go on the stationery, in millimetres from each edge. */
export const letterheadMargin = { top: { min: 10, max: 110, initial: 42 }, bottom: { min: 10, max: 110, initial: 28 }, side: { min: 10, max: 50, initial: 20 } } as const;

export const officeLogoUrl = (version: string | null) =>
  version ? `/api/office/logo?v=${encodeURIComponent(version)}` : null;

const optionalText = (max: number) => z.string().trim().max(max).default('');

export const officeProfileInput = z.object({
  officeName: z.string().trim().min(2, 'Informe o nome do escritório (mínimo 2 caracteres).').max(160).optional(),
  legalAreas: z.array(z.enum(legalAreas)).max(legalAreas.length).optional(),
  practiceSummary: optionalText(600).optional(),
  writingTone: z.enum(['', ...WRITING_TONES]).optional(),
  societyRegistration: optionalText(80).optional(),
  address: optionalText(240).optional(),
  phone: optionalText(40).optional(),
  email: z.union([z.email('Informe um e-mail válido.').max(160), z.literal('')]).optional(),
  website: optionalText(160).optional(),
  footerText: optionalText(240).optional(),
  headerVariant: z.enum(HEADER_VARIANTS).optional(),
  brandColor: z.union([z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Use uma cor hexadecimal como #1452AE.'), z.literal('')]).optional(),
  letterheadTop: z.number().int().min(letterheadMargin.top.min).max(letterheadMargin.top.max).optional(),
  letterheadBottom: z.number().int().min(letterheadMargin.bottom.min).max(letterheadMargin.bottom.max).optional(),
  letterheadSide: z.number().int().min(letterheadMargin.side.min).max(letterheadMargin.side.max).optional(),
});

export type OfficeProfileInput = z.infer<typeof officeProfileInput>;

export type OfficeProfileCard = {
  officeId: string;
  officeName: string;
  legalAreas: LegalArea[];
  practiceSummary: string;
  writingTone: '' | WritingTone;
  societyRegistration: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  footerText: string;
  headerVariant: OfficeHeaderVariant;
  brandColor: string;
  logoUrl: string | null;
  hasLogo: boolean;
  letterheadUrl: string | null;
  hasLetterhead: boolean;
  letterheadTop: number;
  letterheadBottom: number;
  letterheadSide: number;
  hasBranding: boolean;
  updatedAt: string | null;
};
