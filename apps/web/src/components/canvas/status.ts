/*
 * One map from a state to its color, for every module (DESIGN.md, "Meaningful color"). The same state
 * takes the same tone wherever it shows: green done or safe, amber waits on someone or comes due, red
 * late or wrong, Justisia's blue only for what is new for the person or Justisia's own work, and the
 * normal, perpetual states (a task to do, an installment not yet due, a file that is ready) stay plain.
 * `StatusText` draws a tone as words; `SegmentedBar` as a bar. Kept free of React so it can be read
 * by models and tests.
 */

export type StatusTone = "success" | "warning" | "danger" | "lume" | "muted";

/**
 * A date something is due, by whole days from today (negative once it has passed): late in red, today
 * and tomorrow in amber, later neutral. Tasks, deadlines, installments and a case's nearest deadline
 * all read their color here.
 */
export function dueTone(days: number): "danger" | "warning" | "muted" {
  return days < 0 ? "danger" : days <= 1 ? "warning" : "muted";
}

/** A task's own situation, before its date speaks: only a finished one has a color. */
export const TASK_TONES = {
  pending: "muted",
  in_progress: "muted",
  completed: "success",
  cancelled: "muted",
} as const satisfies Record<string, StatusTone>;

/** A signature envelope: waiting on a signer is amber, done green, refused or lapsed red. */
export const ENVELOPE_TONES = {
  draft: "muted",
  sent: "warning",
  in_progress: "warning",
  finalizing: "muted",
  failed: "danger",
  completed: "success",
  declined: "danger",
  voided: "muted",
  expired: "danger",
} as const satisfies Record<string, StatusTone>;

/**
 * A fee proposal with its client: sent waits on the client in amber, the client's answer is new for the
 * person and their turn (Justisia's blue, as a new publication), accepted green, refused or lapsed red.
 */
export const QUOTE_TONES = {
  draft: "muted",
  sent: "warning",
  negotiating: "lume",
  accepted: "success",
  declined: "danger",
  expired: "danger",
  withdrawn: "muted",
} as const satisfies Record<string, StatusTone>;

/** A fee installment, by where it stands. One coming due today or tomorrow is amber through `dueTone`. */
export const INSTALLMENT_TONES = {
  pending: "muted",
  received: "success",
  overdue: "danger",
  cancelled: "muted",
} as const satisfies Record<string, StatusTone>;

/** A court publication: new for the person in Justisia's blue, read plain, one with a deadline amber. */
export const PUBLICATION_TONES = {
  new: "lume",
  read: "muted",
  deadline: "warning",
} as const satisfies Record<string, StatusTone>;

/** A file the Cofre is reading: only a failure has a color; the queue and the reading say so in words. */
export const DOCUMENT_TONES = {
  queued: "muted",
  processing: "muted",
  ready: "muted",
  failed: "danger",
} as const satisfies Record<string, StatusTone>;

/** An OAB the office follows in Processos. */
export const WATCH_TONES = {
  active: "success",
  paused: "warning",
  suspended: "danger",
  cancelled: "muted",
} as const satisfies Record<string, StatusTone>;
