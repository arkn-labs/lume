type CivilDate = { year: number; month: number; day: number };
type CivilDateTime = CivilDate & { hour: number; minute: number; second: number; ms: number };

const formatterCache = new Map<string, Intl.DateTimeFormat>();
const pad2 = (n: number) => String(n).padStart(2, '0');
const pad4 = (n: number) => String(n).padStart(4, '0');

function partsFormatter(timeZone: string) {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

function parsePlainDate(value: string): CivilDate {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new RangeError('Invalid date');
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    throw new RangeError('Invalid date');
  }
  return { year, month, day };
}

function formatPlainDate(d: CivilDate): string {
  return `${pad4(d.year)}-${pad2(d.month)}-${pad2(d.day)}`;
}

export function addPlainDays(day: string, days: number): string {
  const { year, month, day: d } = parsePlainDate(day);
  const next = new Date(Date.UTC(year, month - 1, d + days));
  return `${pad4(next.getUTCFullYear())}-${pad2(next.getUTCMonth() + 1)}-${pad2(next.getUTCDate())}`;
}

function parsePlainDateTime(value: string): CivilDateTime {
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?$/.exec(value);
  if (!match) throw new RangeError('Invalid date-time');
  const date = parsePlainDate(match[1]);
  const hour = Number(match[2]);
  const minute = Number(match[3]);
  const second = match[4] ? Number(match[4]) : 0;
  const ms = match[5] ? Number(match[5].slice(0, 3).padEnd(3, '0')) : 0;
  if (hour > 23 || minute > 59 || second > 59) throw new RangeError('Invalid date-time');
  return { ...date, hour, minute, second, ms };
}

function parseInstantMs(instant: string): number {
  if (!/(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(instant)) throw new RangeError('Invalid instant');
  const ms = Date.parse(instant);
  if (Number.isNaN(ms)) throw new RangeError('Invalid instant');
  return ms;
}

function zonedWallParts(epochMs: number, timeZone: string): CivilDateTime {
  const parts = partsFormatter(timeZone).formatToParts(new Date(epochMs));
  let year = 0;
  let month = 0;
  let day = 0;
  let hour = 0;
  let minute = 0;
  let second = 0;
  for (const part of parts) {
    if (part.type === 'year') year = Number(part.value);
    else if (part.type === 'month') month = Number(part.value);
    else if (part.type === 'day') day = Number(part.value);
    else if (part.type === 'hour') hour = Number(part.value);
    else if (part.type === 'minute') minute = Number(part.value);
    else if (part.type === 'second') second = Number(part.value);
  }
  if (hour === 24) hour = 0;
  const ms = ((epochMs % 1000) + 1000) % 1000;
  return { year, month, day, hour, minute, second, ms };
}

function offsetAt(epochMs: number, timeZone: string): number {
  const p = zonedWallParts(epochMs, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, p.ms);
  return asUtc - epochMs;
}

function formatOffset(offsetMs: number): string {
  const sign = offsetMs < 0 ? '-' : '+';
  const totalSeconds = Math.round(Math.abs(offsetMs) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return seconds
    ? `${sign}${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`
    : `${sign}${pad2(hours)}:${pad2(minutes)}`;
}

function formatZonedOffset(wall: CivilDateTime, offsetMs: number): string {
  const frac = wall.ms ? `.${String(wall.ms).padStart(3, '0').replace(/0+$/, '')}` : '';
  return `${formatPlainDate(wall)}T${pad2(wall.hour)}:${pad2(wall.minute)}:${pad2(wall.second)}${frac}${formatOffset(offsetMs)}`;
}

function formatInstantIso(epochMs: number): string {
  const iso = new Date(epochMs).toISOString();
  return iso.endsWith('.000Z') ? `${iso.slice(0, -5)}Z` : iso.replace(/(\.\d*?[1-9])0+Z$/, '$1Z');
}

function resolveZoned(
  dt: CivilDateTime,
  timeZone: string,
  disambiguation: 'reject' | 'compatible',
): { epochMs: number; offsetMs: number; wall: CivilDateTime } {
  const targetWallMs = Date.UTC(dt.year, dt.month - 1, dt.day, dt.hour, dt.minute, dt.second, dt.ms);
  const approx = targetWallMs - offsetAt(targetWallMs, timeZone);
  const probeOffsets = new Set<number>();
  for (const delta of [-86_400_000, -10_800_000, 0, 10_800_000, 86_400_000]) {
    probeOffsets.add(offsetAt(approx + delta, timeZone));
  }
  const matches: number[] = [];
  for (const offset of probeOffsets) {
    const candidate = targetWallMs - offset;
    const wall = zonedWallParts(candidate, timeZone);
    if (
      wall.year === dt.year &&
      wall.month === dt.month &&
      wall.day === dt.day &&
      wall.hour === dt.hour &&
      wall.minute === dt.minute &&
      wall.second === dt.second &&
      wall.ms === dt.ms
    ) {
      matches.push(candidate);
    }
  }
  matches.sort((a, b) => a - b);

  if (matches.length === 1) {
    const epochMs = matches[0];
    return { epochMs, offsetMs: targetWallMs - epochMs, wall: dt };
  }
  if (matches.length > 1) {
    if (disambiguation === 'reject') {
      throw new RangeError('Ambiguous local time in time zone.');
    }
    const epochMs = matches[0];
    return { epochMs, offsetMs: targetWallMs - epochMs, wall: dt };
  }
  if (disambiguation === 'reject') {
    throw new RangeError('Nonexistent local time in time zone.');
  }
  const offsetBefore = offsetAt(approx - 86_400_000, timeZone);
  const epochMs = targetWallMs - offsetBefore;
  const wall = zonedWallParts(epochMs, timeZone);
  const offsetMs = offsetAt(epochMs, timeZone);
  return { epochMs, offsetMs, wall };
}

export function zonedDateTimeInput(instant: string | null, timeZone: string): string {
  if (!instant) return '';
  try {
    const wall = zonedWallParts(parseInstantMs(instant), timeZone);
    return `${formatPlainDate(wall)}T${pad2(wall.hour)}:${pad2(wall.minute)}`;
  } catch {
    return '';
  }
}

export function zonedIso(local: string, timeZone: string): string {
  const resolved = resolveZoned(parsePlainDateTime(local), timeZone, 'reject');
  return formatZonedOffset(resolved.wall, resolved.offsetMs);
}

export function zonedDayBounds(day: string, timeZone: string): { from: string; to: string } {
  const d = parsePlainDate(day);
  const from = resolveZoned({ ...d, hour: 0, minute: 0, second: 0, ms: 0 }, timeZone, 'compatible');
  const next = parsePlainDate(addPlainDays(formatPlainDate(from.wall), 1));
  const to = resolveZoned(
    { ...next, hour: from.wall.hour, minute: from.wall.minute, second: from.wall.second, ms: from.wall.ms },
    timeZone,
    'compatible',
  );
  return {
    from: formatZonedOffset(from.wall, from.offsetMs),
    to: formatZonedOffset(to.wall, to.offsetMs),
  };
}

export function validTimeZone(value: string) {
  try { partsFormatter(value); return true; } catch { return false; }
}
export function localInstant(day: string, time: string, timeZone: string) {
  // Reject both nonexistent and repeated local times; the person must disambiguate.
  if (!validTimeZone(timeZone)) throw new RangeError('Informe um fuso horário válido.');
  let local: CivilDateTime;
  try { local = parsePlainDateTime(`${day}T${time}`); }
  catch { throw new RangeError('Informe uma data e um horário válidos.'); }
  try { return formatInstantIso(resolveZoned(local, timeZone, 'reject').epochMs); }
  catch { throw new RangeError('Esse horário não existe ou se repete na mudança de horário de verão desse fuso. Escolha outro horário válido.'); }
}
export function temporalCandidates(message: string, referenceAt: string, timeZone: string) {
  const dates = new Set<string>(); const times = new Set<string>(); const questions: string[] = [];
  if (!validTimeZone(timeZone)) return { dates: [], times: [], questions: ['Informe o fuso para interpretar as datas.'] };
  const todayParts = zonedWallParts(parseInstantMs(referenceAt), timeZone);
  const today = formatPlainDate(todayParts);
  const utcDay = new Date(Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day)).getUTCDay();
  const todayDayOfWeek = utcDay === 0 ? 7 : utcDay;
  const text = message.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  for (const match of text.matchAll(/\b(\d{4}-\d{2}-\d{2})\b|\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g)) {
    try { dates.add(formatPlainDate(parsePlainDate(match[1] || `${match[4]}-${match[3].padStart(2, '0')}-${match[2].padStart(2, '0')}`))); }
    catch { questions.push('Confira a data informada.'); }
  }
  if (/\bhoje\b/.test(text)) dates.add(today);
  if (/\bamanha\b/.test(text)) dates.add(addPlainDays(today, /depois de amanha/.test(text) ? 2 : 1));
  const relative = /\bdaqui a (\d{1,3}) dias?\b/.exec(text);
  if (relative) dates.add(addPlainDays(today, Number(relative[1])));
  if (/\b\d{1,2}\/\d{1,2}(?!\/\d{4})\b/.test(text) && !dates.size) questions.push('Informe o ano da data.');
  const weekdays = ['segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado', 'domingo'];
  if (!dates.size) {
    for (const [index, day] of weekdays.entries()) {
      if (new RegExp(`\\b${day}(?:-feira)?\\b`).test(text)) {
        dates.add(addPlainDays(today, (index + 1 - todayDayOfWeek + 7) % 7));
      }
    }
  }
  for (const match of text.matchAll(/\b(\d{1,2})(?::|h)(\d{2})?\b|\bas?\s+(\d{1,2})(?!\d)\b/g)) {
    const hour = Number(match[1] ?? match[3]); const minute = Number(match[2] ?? 0);
    if (hour < 24 && minute < 60) times.add(`${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`);
    else questions.push('Confira o horário informado.');
  }
  return { dates: [...dates], times: [...times], questions };
}
