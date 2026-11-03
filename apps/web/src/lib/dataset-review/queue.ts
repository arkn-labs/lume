import type { DatasetExample, SavedReview, SaveReviewInput } from './contracts';

/** Lógica pura da fila de revisão: progresso, próximo pendente, filtros, atalhos e rótulos. */

type Task = DatasetExample['task'];
type Verdict = SavedReview['verdict'];

export const taskLabels: Record<Task, string> = {
  GERAR: 'Redigir peça',
  REVISAR: 'Revisar texto',
  RESUMIR: 'Resumir',
};

const capitalize = (text: string) => text ? text.charAt(0).toUpperCase() + text.slice(1) : text;

/** Nome humano do exemplo ("Petição inicial, área civil"); o id fica como detalhe secundário. */
export function exampleTitle(example: Pick<DatasetExample, 'tipoPeca' | 'area'>) {
  return `${capitalize(example.tipoPeca)}, área ${example.area.toLocaleLowerCase('pt-BR')}`;
}

export type QueueFilters = { task: 'all' | Task; status: 'all' | 'pending' | 'done' };

export function filterQueue<T extends Pick<DatasetExample, 'id' | 'task'>>(
  examples: readonly T[], reviewed: ReadonlySet<string>, filters: QueueFilters,
) {
  return examples.filter(example =>
    (filters.task === 'all' || example.task === filters.task) &&
    (filters.status === 'all' || (filters.status === 'pending') === !reviewed.has(example.id)));
}

export type ReviewProgress = {
  total: number; reviewed: number; pending: number; percent: number;
  approved: number; corrected: number; rejected: number; done: boolean;
};

/** Conta só revisões de exemplos que ainda existem; uma revisão por exemplo. */
export function reviewProgress(
  examples: readonly Pick<DatasetExample, 'id'>[],
  reviews: readonly Pick<SavedReview, 'exampleId' | 'verdict'>[],
): ReviewProgress {
  const ids = new Set(examples.map(example => example.id));
  const latest = new Map<string, Verdict>();
  for (const review of reviews) if (ids.has(review.exampleId)) latest.set(review.exampleId, review.verdict);
  const verdicts = [...latest.values()];
  const total = ids.size;
  const reviewed = latest.size;
  return {
    total, reviewed, pending: total - reviewed,
    percent: total ? Math.round(reviewed / total * 100) : 0,
    approved: verdicts.filter(verdict => verdict === 'approved').length,
    corrected: verdicts.filter(verdict => verdict === 'approved_with_corrections').length,
    rejected: verdicts.filter(verdict => verdict === 'rejected').length,
    done: total > 0 && reviewed === total,
  };
}

/** "3 aprovados, 1 corrigido, 2 reprovados", sem os zeros. */
export function progressBreakdown(progress: Pick<ReviewProgress, 'approved' | 'corrected' | 'rejected'>) {
  const parts: string[] = [];
  if (progress.approved) parts.push(`${progress.approved} ${progress.approved === 1 ? 'aprovado' : 'aprovados'}`);
  if (progress.corrected) parts.push(`${progress.corrected} ${progress.corrected === 1 ? 'corrigido' : 'corrigidos'}`);
  if (progress.rejected) parts.push(`${progress.rejected} ${progress.rejected === 1 ? 'reprovado' : 'reprovados'}`);
  return parts.join(', ');
}

/** O primeiro pendente da fila; sem pendentes, o primeiro item. */
export function firstPendingId(order: readonly string[], reviewed: ReadonlySet<string>) {
  return order.find(id => !reviewed.has(id)) ?? order[0];
}

/** O próximo pendente depois do atual, voltando ao começo da fila; nunca o próprio atual. */
export function nextPendingId(order: readonly string[], reviewed: ReadonlySet<string>, currentId: string) {
  const start = order.indexOf(currentId);
  for (let step = 1; step <= order.length; step += 1) {
    const id = order[(start + step + order.length) % order.length];
    if (id !== currentId && !reviewed.has(id)) return id;
  }
  return undefined;
}

/** O vizinho na fila, sem dar a volta. Fora da fila, "próximo" é o primeiro e "anterior" o último. */
export function neighborId(order: readonly string[], currentId: string, delta: 1 | -1) {
  const index = order.indexOf(currentId);
  if (index === -1) return delta === 1 ? order[0] : order[order.length - 1];
  return order[index + delta];
}

/** O planejamento `<think>` do modelo, separado da resposta. */
export function splitThink(text: string) {
  const trimmed = text.trim();
  if (trimmed.startsWith('<think>') && trimmed.includes('</think>')) {
    const [think, ...rest] = trimmed.slice('<think>'.length).split('</think>');
    return { think: think.trim(), body: rest.join('</think>').trim() };
  }
  return { think: '', body: text };
}

const normalize = (text: string) => text.replace(/\r\n/g, '\n').trimEnd();

/** Quanto a correção mudou o texto: tira o começo e o fim iguais e conta o que sobrou. */
export function editStats(original: string, corrected: string) {
  const a = normalize(original);
  const b = normalize(corrected);
  if (a === b) return { changed: false, changedChars: 0 };
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end += 1;
  return { changed: true, changedChars: Math.max(a.length, b.length) - start - end };
}

/** O veredito de "Aprovar": com o texto alterado, é aprovação com correções. */
export function approveVerdict(original: string, corrected: string): Verdict {
  return editStats(original, corrected).changed ? 'approved_with_corrections' : 'approved';
}

/** Formulário de partida: a revisão salva ou, para um exemplo novo, os valores neutros de sempre. */
export function initialReviewForm(example: DatasetExample, existing?: SavedReview): SaveReviewInput {
  if (existing) {
    return {
      exampleId: example.id, verdict: existing.verdict, scores: existing.scores,
      issueTags: existing.issueTags, thinkRating: existing.thinkRating, confidence: existing.confidence,
      correctedAssistant: existing.correctedAssistant || example.assistant, comments: existing.comments,
    };
  }
  return {
    exampleId: example.id, verdict: 'approved',
    scores: { legal: 3, fidelity: 3, structure: 3, writing: 3, usefulness: 3 },
    issueTags: [],
    thinkRating: splitThink(example.assistant).think ? 'adequate' : 'not_applicable',
    confidence: 'high', correctedAssistant: example.assistant, comments: '',
  };
}

export type ShortcutAction = 'next' | 'previous' | 'approve' | 'correct' | 'reject' | 'details' | 'prompt' | 'cancel' | 'save';

/** Atalhos de teclado. Digitando, só Ctrl/Cmd+Enter vale; letras soltas nunca disparam num campo. */
export function shortcutFor(input: {
  key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; typing: boolean;
}): ShortcutAction | null {
  if (input.key === 'Enter' && (input.ctrlKey || input.metaKey) && !input.altKey) return 'save';
  if (input.typing || input.ctrlKey || input.metaKey || input.altKey) return null;
  if (input.key === 'Escape') return 'cancel';
  switch (input.key.toLowerCase()) {
    case 'j': return 'next';
    case 'k': return 'previous';
    case 'a': return 'approve';
    case 'c': return 'correct';
    case 'r': return 'reject';
    case 'd': return 'details';
    case 'p': return 'prompt';
    default: return null;
  }
}
