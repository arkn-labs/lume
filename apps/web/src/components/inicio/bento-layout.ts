import { BENTO_CARD_IDS, type BentoCardId } from './bento-preferences';

/**
 * How the person arranged Início: what shares the page (the composer, the cards or both), the order of
 * the cards and how many of the grid's six columns each one takes. Kept in this browser, beside the
 * choice of which cards show.
 */
export const BENTO_LAYOUT_KEY = 'k5.inicio.layout.v1';

export const INICIO_VIEWS = ['compose', 'split', 'cards'] as const;
export type InicioView = (typeof INICIO_VIEWS)[number];

/** A third, a half, two thirds or the whole row. */
export const BENTO_SPANS = [2, 3, 4, 6] as const;
export type BentoSpan = (typeof BENTO_SPANS)[number];

export type BentoLayout = { view: InicioView; order: BentoCardId[]; spans: Record<BentoCardId, BentoSpan> };

const DEFAULT_ORDER: readonly BentoCardId[] = ['working', 'needs', 'activity', 'agenda', 'cases', 'alerts', 'recents'];
const DEFAULT_SPANS: Record<BentoCardId, BentoSpan> = { working: 2, needs: 4, activity: 3, agenda: 3, cases: 4, alerts: 2, recents: 6 };
export const DEFAULT_BENTO_LAYOUT: BentoLayout = Object.freeze({ view: 'split', order: [...DEFAULT_ORDER], spans: { ...DEFAULT_SPANS } }) as BentoLayout;

const isCard = (value: unknown): value is BentoCardId => (BENTO_CARD_IDS as readonly unknown[]).includes(value);
const isSpan = (value: unknown): value is BentoSpan => (BENTO_SPANS as readonly unknown[]).includes(value);

export function parseBentoLayout(raw: string | null | undefined): BentoLayout {
  if (!raw) return DEFAULT_BENTO_LAYOUT;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return DEFAULT_BENTO_LAYOUT;
    const record = parsed as Record<string, unknown>;
    const saved = Array.isArray(record.order) ? [...new Set(record.order.filter(isCard))] : [];
    // A card added to the product after the layout was saved goes to the end instead of vanishing.
    const order = [...saved, ...DEFAULT_ORDER.filter((id) => !saved.includes(id))];
    const savedSpans = record.spans && typeof record.spans === 'object' ? (record.spans as Record<string, unknown>) : {};
    const spans = { ...DEFAULT_SPANS };
    for (const id of BENTO_CARD_IDS) if (isSpan(savedSpans[id])) spans[id] = savedSpans[id];
    const view = (INICIO_VIEWS as readonly unknown[]).includes(record.view) ? (record.view as InicioView) : 'split';
    return { view, order, spans };
  } catch {
    return DEFAULT_BENTO_LAYOUT;
  }
}

export function isDefaultBentoArrangement(layout: BentoLayout): boolean {
  return layout.order.every((id, index) => id === DEFAULT_ORDER[index]) && BENTO_CARD_IDS.every((id) => layout.spans[id] === DEFAULT_SPANS[id]);
}

/** `id` leaves its place and lands where `target` is, pushing it along. */
export function moveBentoCard(order: readonly BentoCardId[], id: BentoCardId, target: BentoCardId): BentoCardId[] {
  if (id === target) return [...order];
  const from = order.indexOf(id);
  const to = order.indexOf(target);
  if (from < 0 || to < 0) return [...order];
  const next = order.filter((item) => item !== id);
  next.splice(to, 0, id);
  return next;
}

/** One step among the cards that show: hidden cards are skipped, as the person cannot see them. */
export function stepBentoCard(order: readonly BentoCardId[], id: BentoCardId, direction: -1 | 1, visible: (id: BentoCardId) => boolean): BentoCardId[] {
  const shown = order.filter(visible);
  const neighbour = shown[shown.indexOf(id) + direction];
  return neighbour && shown.includes(id) ? moveBentoCard(order, id, neighbour) : [...order];
}

export function stepBentoSpan(span: BentoSpan, direction: -1 | 1): BentoSpan {
  return BENTO_SPANS[Math.min(BENTO_SPANS.length - 1, Math.max(0, BENTO_SPANS.indexOf(span) + direction))];
}

/** The width nearest to `columns`, for a drag that ends between two of them. */
export function nearestBentoSpan(columns: number): BentoSpan {
  return BENTO_SPANS.reduce((best, span) => (Math.abs(span - columns) < Math.abs(best - columns) ? span : best), BENTO_SPANS[0]);
}

function storage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try { return window.localStorage; } catch { return null; }
}

const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cached: BentoLayout = DEFAULT_BENTO_LAYOUT;

export function readBentoLayoutSnapshot(): BentoLayout {
  const store = storage();
  if (!store) return cached;
  try {
    const raw = store.getItem(BENTO_LAYOUT_KEY);
    if (raw === cachedRaw) return cached;
    cachedRaw = raw;
    cached = parseBentoLayout(raw);
    return cached;
  } catch {
    return cached;
  }
}

export const serverBentoLayoutSnapshot = (): BentoLayout => DEFAULT_BENTO_LAYOUT;

export function writeBentoLayout(change: Partial<BentoLayout>): BentoLayout {
  const next = parseBentoLayout(JSON.stringify({ ...readBentoLayoutSnapshot(), ...change }));
  const raw = JSON.stringify(next);
  try { storage()?.setItem(BENTO_LAYOUT_KEY, raw); } catch { /* private browsing: the layout lasts for this visit */ }
  cachedRaw = raw;
  cached = next;
  for (const listener of listeners) listener();
  return next;
}

/** Order and widths go back to the product's; the chosen view stays. */
export function resetBentoArrangement(): BentoLayout {
  return writeBentoLayout({ order: [...DEFAULT_ORDER], spans: { ...DEFAULT_SPANS } });
}

export function subscribeBentoLayout(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window === 'undefined') return () => { listeners.delete(listener); };
  const onStorage = (event: StorageEvent) => { if (event.key === null || event.key === BENTO_LAYOUT_KEY) { cachedRaw = undefined; listener(); } };
  window.addEventListener('storage', onStorage);
  return () => { listeners.delete(listener); window.removeEventListener('storage', onStorage); };
}
