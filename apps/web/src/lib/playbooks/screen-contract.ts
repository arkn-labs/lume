import { z } from 'zod';

/**
 * What a playbook's page shows, written in docs/playbooks/telas.json and compiled to screens.json by
 * scripts/generate-playbooks.ts. None of it reaches the model: the Lume reads only the roteiro itself.
 */
const tone = z.enum(['success', 'warning', 'danger', 'muted']);
const line = z.string().trim().min(1).max(320);

const colors = z.object({
  tipo: z.literal('cores'), titulo: line, intro: line.optional(), nota: line.optional(),
  linhas: z.array(z.object({
    tom: tone, rotulo: line, texto: line,
    /** One dot per point, `g`reen, `y`ellow or `r`ed, with its meaning in words. */
    faixa: z.string().regex(/^[gyr]+$/).optional(), faixaRotulo: line.optional(),
  })).min(2),
});
const points = z.object({
  tipo: z.literal('pontos'), titulo: line, inicial: z.number().int().min(0).optional(),
  /** What the green and red column mean when they are not the plain colors. */
  verde: line.optional(), vermelho: line.optional(),
  itens: z.array(z.object({ nome: line, verde: line.optional(), amarelo: line.optional(), vermelho: line.optional() })).min(2),
});
const topics = z.object({ tipo: z.literal('temas'), titulo: line, nota: line.optional(), itens: z.array(z.object({ nome: line, texto: line })).min(2) });
const matrix = z.object({
  tipo: z.literal('matriz'), titulo: line, colunas: z.array(line).min(2), notas: z.array(line).optional(),
  linhas: z.array(z.object({ rotulo: line, celulas: z.array(z.union([z.boolean(), z.object({ texto: line, tom: tone })])) })).min(2),
});
const list = z.object({ tipo: z.literal('lista'), titulo: line, intro: line.optional(), itens: z.array(line).min(2) });
const deadlines = z.object({
  tipo: z.literal('prazos'), titulo: line, nota: line.optional(),
  itens: z.array(z.object({ quando: line, oque: line, tom: tone.optional() })).min(2),
});

export const playbookScreenSource = z.object({
  resumo: line,
  /** You, the Lume, you. A roteiro whose page opens straight on its picture has none. */
  passos: z.tuple([line, line, line]).optional(),
  secoes: z.array(z.discriminatedUnion('tipo', [colors, points, topics, matrix, list, deadlines])).min(1),
  exemplos: z.array(line).min(1),
});
export type PlaybookScreenSource = z.infer<typeof playbookScreenSource>;
export type PlaybookSection = PlaybookScreenSource['secoes'][number];

/** How the roteiro's citations stand, counted from its marks. `conferidasEm` is empty when the dates differ. */
export type PlaybookCitations = { conferidas: number; conferidasEm: string | null; consolidadas: number; verificar: number };
export type PlaybookScreen = PlaybookScreenSource & { citacoes: PlaybookCitations };

export function citationsFromMarks(content: string): PlaybookCitations {
  const dates = [...content.matchAll(/\[conferido ([a-z]{3}\/\d{4})\]/g)].map(match => match[1]!);
  return {
    conferidas: dates.length,
    conferidasEm: new Set(dates).size === 1 ? dates[0]! : null,
    consolidadas: (content.match(/\[consolidado\]/g) ?? []).length,
    verificar: (content.match(/\[verificar(?:-dispositivo)?\]/g) ?? []).length,
  };
}
