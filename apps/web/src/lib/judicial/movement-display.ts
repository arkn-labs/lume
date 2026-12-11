import { readableName } from './publication-display';

/**
 * How the cover and the movements of a linked proceeding read in a case's "Processos" panel.
 *
 * Kept free of React and of the database so the rules can be tested alone: the court's own clock is
 * shown as the source wrote it, one side of the proceeding reads against the other, and the state
 * of the panel is decided once from the source, the latest collection and what was collected.
 */

export type MovementParty = { name: string; pole: 'active' | 'passive' | null };

function side(names: string[]): string {
  return names.length > 1 ? `${names[0]} e outros` : names[0];
}

/** "Maria da Silva e outros × Banco do Brasil S/A": the first name of each side, active first. */
export function partiesSummary(parties: readonly MovementParty[] | null | undefined): string | null {
  const seen = new Set<string>();
  const named = (parties ?? []).flatMap((party) => {
    const name = readableName(party.name);
    const key = name?.toLocaleLowerCase('pt-BR');
    if (!name || !key || seen.has(key)) return [];
    seen.add(key);
    return [{ name, pole: party.pole }];
  });
  if (!named.length) return null;
  const active = named.filter((party) => party.pole === 'active').map((party) => party.name);
  const passive = named.filter((party) => party.pole === 'passive').map((party) => party.name);
  if (active.length && passive.length) return `${side(active)} × ${side(passive)}`;
  return side(named.map((party) => party.name));
}

const ISO = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

type Parts = { date: string; time: string | null; day: string };

/**
 * Reads the digits of an ISO 8601 instant as written. No `Date` is involved, so an instant that
 * carries the court's offset shows the court's wall clock whatever zone the browser is in.
 */
function isoParts(value: string | null | undefined): Parts | null {
  const match = value ? ISO.exec(value.trim()) : null;
  if (!match) return null;
  const [, year, month, day, hour, minute, zone] = match;
  // An instant in UTC is not the court's clock; the time says so instead of passing for local.
  const time = hour === undefined ? null : `${hour}:${minute}${zone === 'Z' ? ' UTC' : ''}`;
  return { date: `${day}/${month}/${year}`, time, day: `${year}-${month}-${day}` };
}

/** The day of an instant in the clock it was written in: "03/02/2025". */
export function courtDate(value: string | null | undefined): string | null {
  return isoParts(value)?.date ?? null;
}

export type MovementWhen = {
  /** "17/07/2026", or the source's own text when it is not a date this module can read. */
  date: string;
  /** "09:36" when the source gave a time; null when it gave only the day. */
  time: string | null;
  /** Value for a `<time dateTime>`; null when the text could not be read. */
  dateTime: string | null;
};

/** When a movement happened, in the court's clock. On `date` precision there is no time to show. */
export function movementWhen(movement: { eventAt: string; eventPrecision: 'date' | 'minute' | 'second' }): MovementWhen {
  const parts = isoParts(movement.eventAt);
  if (!parts) return { date: movement.eventAt, time: null, dateTime: null };
  if (movement.eventPrecision === 'date' || parts.time === null) return { date: parts.date, time: null, dateTime: parts.day };
  return { date: parts.date, time: parts.time, dateTime: movement.eventAt.trim() };
}

export type MovementSource = {
  enabled: boolean;
  liveTransportEnabled: boolean;
  permissions: { query: string; cache: string };
};

export type MovementJob = { status: string; errorCode: string | null };

/**
 * Whether a query to this source can be queued at all: the same gate the scheduler, the collector
 * and "Atualizar" apply (source enabled, consulting and storing both cleared).
 */
export function sourceAcceptsQueries(source: MovementSource | null | undefined): boolean {
  return Boolean(source?.enabled && source.permissions.query === 'permitido' && source.permissions.cache === 'permitido');
}

export type MovementState =
  /** A collection is queued or running. */
  | 'consulting'
  /** The court source is not in use yet: no query runs, whatever the person asks. */
  | 'source_inactive'
  /** The court's public query does not show this proceeding; it may be under seal. */
  | 'unavailable'
  /** The latest collection failed for another reason; asking again may work. */
  | 'failed'
  /** Confirmed and never consulted, with nothing queued. */
  | 'not_consulted'
  /** Consulted, and the court has no movement for it. */
  | 'empty'
  | 'ready';

const SETTLED_BADLY = new Set(['failed', 'quarantined', 'cancelled']);

/**
 * The one state the movements of a confirmed link are in. Order matters: work in flight is said
 * first, then why nothing can come (the source, the seal), then a failure, and only then what the
 * collected data itself says. Movements already collected stay on screen in every state.
 */
export function movementState(input: {
  source: MovementSource | null | undefined;
  job: MovementJob | null | undefined;
  lastCollectedAt: string | null | undefined;
  movementCount: number;
}): MovementState {
  const { source, job } = input;
  if (job && (job.status === 'queued' || job.status === 'running')) return 'consulting';

  const settledBadly = Boolean(job && SETTLED_BADLY.has(job.status));
  if (source && !sourceAcceptsQueries(source)) return 'source_inactive';
  // The collector's own answer when the source was switched off between the request and the run.
  if (settledBadly && job?.errorCode === 'human_action_required') return 'source_inactive';
  if (job?.status === 'failed' && job.errorCode === 'not_found_in_source') return 'unavailable';
  // Cleared on paper but with no real access yet: the collection cannot have reached the court.
  if (settledBadly && source && !source.liveTransportEnabled) return 'source_inactive';
  if (job && (job.status === 'failed' || job.status === 'quarantined')) return 'failed';

  if (!input.lastCollectedAt) return 'not_consulted';
  return input.movementCount > 0 ? 'ready' : 'empty';
}
