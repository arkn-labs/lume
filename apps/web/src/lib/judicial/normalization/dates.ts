/**
 * Court sources publish dates at whatever precision they hold. Section 6 of the plan: keep the
 * original timezone and precision, and never invent a time for a date that had none.
 *
 * A movement dated "12/03/2025" becomes `2025-03-12` with precision `date`. Turning it into
 * `2025-03-12T00:00:00Z` would silently place it on the previous day in Brasília and make a
 * deadline computed from it wrong by one day.
 */

export type DatePrecision = 'date' | 'minute' | 'second';

export type SourceDate = {
  /** ISO 8601, truncated to the precision the source actually provided. */
  value: string;
  precision: DatePrecision;
  /** Offset as the source wrote it, or null when it published a local date with no zone. */
  timezone: string | null;
};

const ISO_WITH_ZONE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/;
const ISO_DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const BR_DATE = /^(\d{2})\/(\d{2})\/(\d{4})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/;
const COMPACT_DATE = /^(\d{4})(\d{2})(\d{2})$/;
/** MNI's `tipoDataHora`: AAAAMMDDHHMMSS, the court's local time with no offset. */
const COMPACT_DATE_TIME = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/;

function isRealDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const probe = new Date(Date.UTC(year, month - 1, day));
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day;
}

function normalizeZone(zone: string | undefined): string | null {
  if (!zone) return null;
  if (zone === 'Z') return 'Z';
  const compact = zone.replace(':', '');
  return `${compact.slice(0, 3)}:${compact.slice(3)}`;
}

/**
 * Parses the formats Brazilian court sources actually emit. Returns null rather than guessing:
 * an unparseable date belongs in the rejected count, not in a row with a plausible-looking value.
 */
export function parseSourceDate(input: string | null | undefined): SourceDate | null {
  if (input === null || input === undefined) return null;
  const raw = String(input).trim();
  if (!raw) return null;

  const compact = COMPACT_DATE.exec(raw);
  if (compact) {
    const [, year, month, day] = compact;
    if (!isRealDate(Number(year), Number(month), Number(day))) return null;
    return { value: `${year}-${month}-${day}`, precision: 'date', timezone: null };
  }

  const compactTime = COMPACT_DATE_TIME.exec(raw);
  if (compactTime) {
    const [, year, month, day, hour, minute, second] = compactTime;
    if (!isRealDate(Number(year), Number(month), Number(day))) return null;
    if (Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59) return null;
    // Local time of the court, zone not stated: `null`, for the same reason as the dd/mm/yyyy case.
    return { value: `${year}-${month}-${day}T${hour}:${minute}:${second}`, precision: 'second', timezone: null };
  }

  const dateOnly = ISO_DATE_ONLY.exec(raw);
  if (dateOnly) {
    const [, year, month, day] = dateOnly;
    if (!isRealDate(Number(year), Number(month), Number(day))) return null;
    return { value: raw, precision: 'date', timezone: null };
  }

  const withZone = ISO_WITH_ZONE.exec(raw);
  if (withZone) {
    const [, year, month, day, hour, minute, second, zone] = withZone;
    if (!isRealDate(Number(year), Number(month), Number(day))) return null;
    if (Number(hour) > 23 || Number(minute) > 59 || (second && Number(second) > 59)) return null;
    const base = `${year}-${month}-${day}T${hour}:${minute}`;
    return second
      ? { value: `${base}:${second}`, precision: 'second', timezone: normalizeZone(zone) }
      : { value: base, precision: 'minute', timezone: normalizeZone(zone) };
  }

  const brazilian = BR_DATE.exec(raw);
  if (brazilian) {
    const [, day, month, year, hour, minute, second] = brazilian;
    if (!isRealDate(Number(year), Number(month), Number(day))) return null;
    if (!hour) return { value: `${year}-${month}-${day}`, precision: 'date', timezone: null };
    if (Number(hour) > 23 || Number(minute) > 59 || (second && Number(second) > 59)) return null;
    const base = `${year}-${month}-${day}T${hour}:${minute}`;
    // Courts publish local times without an offset. Recording `null` says "we do not know the
    // zone", which is true and checkable; assuming -03:00 would be neither.
    return second
      ? { value: `${base}:${second}`, precision: 'second', timezone: null }
      : { value: base, precision: 'minute', timezone: null };
  }

  return null;
}

/** The instant Lume acted, always UTC and always at second precision. */
export function nowIso(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Inclusive window for an incremental sweep. The overlap is deliberate (section 7 step 6): a
 * source that publishes late would otherwise fall into the gap between two exact windows.
 */
export function overlappingWindow(watermark: string | null, until: string, overlapDays: number): { from: string; to: string } {
  const end = until.slice(0, 10);
  if (!watermark) return { from: end, to: end };
  const start = new Date(`${watermark.slice(0, 10)}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - overlapDays);
  const from = start.toISOString().slice(0, 10);
  return { from: from < end ? from : end, to: end };
}

/** Days between two ISO dates, used to refuse a window wider than the source documents. */
export function windowDays(from: string, to: string): number {
  const start = Date.parse(`${from.slice(0, 10)}T00:00:00Z`);
  const end = Date.parse(`${to.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return Number.NaN;
  return Math.round((end - start) / 86_400_000) + 1;
}

/**
 * IANA zone of each court, by the installation's `courtCode`. Explicit on purpose: MNI sends the
 * court's wall clock with no offset, and a court that is not listed here has no known zone. It is
 * refused at ingestion rather than assumed to keep Brasília time (Acre and Amazonas do not).
 */
const COURT_TIME_ZONES: Readonly<Record<string, string>> = {
  TJPE: 'America/Recife',
};

export function courtTimeZone(courtCode: string): string | null {
  return COURT_TIME_ZONES[courtCode.trim().toUpperCase()] ?? null;
}

const zoneFormatters = new Map<string, Intl.DateTimeFormat>();

/** Wall-clock fields of an instant in a zone, or null when the runtime does not know the zone. */
function wallClock(instantMs: number, zone: string): { year: number; month: number; day: number; hour: number; minute: number; second: number } | null {
  let formatter = zoneFormatters.get(zone);
  if (!formatter) {
    try {
      formatter = new Intl.DateTimeFormat('en-US', {
        timeZone: zone, hourCycle: 'h23',
        year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
      });
    } catch {
      return null;
    }
    zoneFormatters.set(zone, formatter);
  }
  if (!Number.isFinite(instantMs)) return null;
  const fields: Record<string, number> = {};
  for (const part of formatter.formatToParts(new Date(instantMs))) {
    if (part.type !== 'literal') fields[part.type] = Number(part.value);
  }
  return { year: fields.year, month: fields.month, day: fields.day, hour: fields.hour, minute: fields.minute, second: fields.second };
}

/** How far the zone's wall clock is ahead of UTC at that instant, in milliseconds. */
function zoneOffsetMs(instantMs: number, zone: string): number | null {
  const clock = wallClock(instantMs, zone);
  if (!clock) return null;
  const asUtc = Date.UTC(clock.year, clock.month - 1, clock.day, clock.hour, clock.minute, clock.second);
  return asUtc - Math.floor(instantMs / 1000) * 1000;
}

const LOCAL_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?$/;

function pad(value: number, length = 2): string {
  return String(value).padStart(length, '0');
}

/**
 * The UTC instant of a wall-clock time in a zone (`2026-07-17T09:36:26` in `America/Recife` is
 * `2026-07-17T12:36:26Z`). A date with no time is read as that day's midnight in the zone. The
 * offset is the zone's own at that date, daylight saving included, never a fixed -03:00. Returns
 * null for a value that is not a local date-time or a zone the runtime does not know.
 */
export function zonedTimeToUtc(local: string, zone: string): string | null {
  const match = LOCAL_DATE_TIME.exec(local.trim());
  if (!match) return null;
  const [, year, month, day, hour = '00', minute = '00', second = '00'] = match;
  if (!isRealDate(Number(year), Number(month), Number(day))) return null;
  if (Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59) return null;

  const wall = Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second));
  const first = zoneOffsetMs(wall, zone);
  if (first === null) return null;
  // The offset was read at the wrong instant (the wall time taken as UTC). Reading it again at the
  // corrected instant settles the hours around a daylight-saving change.
  const corrected = zoneOffsetMs(wall - first, zone);
  if (corrected === null) return null;
  return new Date(wall - corrected).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/** The wall-clock time of an instant in a zone, as `YYYY-MM-DDTHH:MM:SS` with no offset. */
export function utcToZonedTime(instant: string | number, zone: string): string | null {
  const clock = wallClock(typeof instant === 'number' ? instant : Date.parse(instant), zone);
  if (!clock) return null;
  return `${pad(clock.year, 4)}-${pad(clock.month)}-${pad(clock.day)}T${pad(clock.hour)}:${pad(clock.minute)}:${pad(clock.second)}`;
}

/** ISO 8601 with the zone's offset at that instant (`2026-07-17T09:36:26-03:00`). */
export function isoInZone(instant: string | number, zone: string): string | null {
  const instantMs = typeof instant === 'number' ? instant : Date.parse(instant);
  const local = utcToZonedTime(instantMs, zone);
  const offset = zoneOffsetMs(instantMs, zone);
  if (local === null || offset === null) return null;
  const minutes = Math.round(Math.abs(offset) / 60_000);
  return `${local}${offset < 0 ? '-' : '+'}${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/**
 * Resolves what a source wrote as the moment of an event into a UTC instant plus the zone it was
 * read in. An instant that carries its own offset keeps it; a local one needs the court's zone,
 * and without it the answer is null: the caller refuses the record instead of guessing.
 */
export function resolveEventInstant(
  eventAt: string,
  eventTimezone: string | null,
  courtZone: string | null,
): { utc: string; zone: string } | null {
  if (eventTimezone !== null) {
    const parsed = parseSourceDate(`${eventAt}${eventTimezone}`);
    if (!parsed || parsed.timezone === null) return null;
    const instantMs = Date.parse(`${parsed.precision === 'minute' ? `${parsed.value}:00` : parsed.value}${parsed.timezone}`);
    if (Number.isNaN(instantMs)) return null;
    return { utc: new Date(instantMs).toISOString().replace(/\.\d{3}Z$/, 'Z'), zone: parsed.timezone };
  }
  if (!courtZone) return null;
  const utc = zonedTimeToUtc(eventAt, courtZone);
  return utc ? { utc, zone: courtZone } : null;
}
