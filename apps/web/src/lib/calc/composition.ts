import type { CalculationResult } from './contracts';

export type CompositionPart = { label: string; cents: number };

const SHOWN_ROWS = 3;

/**
 * What a total is made of, for the bar over the memory: by column (principal, correction, interest,
 * penalty) when more than one has value, otherwise by the largest rows. Null unless the parts add up
 * to the total exactly: a bar that does not add up would say something the calculation does not.
 */
export function totalComposition(result: CalculationResult): CompositionPart[] | null {
  const { rows, totalCents } = result;
  if (totalCents <= 0 || rows.length === 0 || rows.some((row) => row.unit)) return null;
  const sum = (pick: (row: CalculationResult['rows'][number]) => number) => rows.reduce((total, row) => total + pick(row), 0);
  const columns: CompositionPart[] = [
    { label: 'Principal', cents: sum((row) => row.principalCents) },
    { label: 'Correção', cents: sum((row) => row.correctionCents) },
    { label: 'Juros', cents: sum((row) => row.interestCents) },
    { label: 'Multa', cents: sum((row) => row.penaltyCents) },
  ];
  const filled = columns.filter((part) => part.cents !== 0);
  if (filled.length >= 2 && filled.every((part) => part.cents > 0) && filled.reduce((total, part) => total + part.cents, 0) - sum((row) => row.paidCents) === totalCents && sum((row) => row.paidCents) === 0) return filled;
  // A rubric worth nothing is not a part of the total; a negative one (a discount) makes the parts not add up to a whole.
  const worth = rows.filter((row) => row.totalCents !== 0);
  if (worth.length < 2 || worth.some((row) => row.totalCents < 0) || sum((row) => row.totalCents) !== totalCents) return null;
  const sorted = [...worth].sort((a, b) => b.totalCents - a.totalCents);
  const top = sorted.slice(0, SHOWN_ROWS).map((row): CompositionPart => ({ label: row.label, cents: row.totalCents }));
  const rest = sorted.slice(SHOWN_ROWS).reduce((total, row) => total + row.totalCents, 0);
  return rest > 0 ? [...top, { label: 'Outras rubricas', cents: rest }] : top;
}
