import { localDate } from '@k5/contracts/agenda';
import { googleEventZone } from '@k5/contracts/google-event-zone';
import type { Calendar, GoogleOperationState, PersonalEvent } from '@k5/contracts/google';
import { civilDate, typedDate } from './dates';
import { googleCall } from './google';

/** Which occurrences of a recurring event a change reaches, as the web's "Aplicar a". */
export type EventScope = 'occurrence' | 'following' | 'series';
export const scopes: { value: EventScope; label: string }[] = [
  { value: 'occurrence', label: 'Só esta ocorrência' }, { value: 'following', label: 'Esta e as próximas' }, { value: 'series', label: 'Série inteira' },
];

/**
 * The web's event dialog (components/google/calendar-panel.tsx) as the phone types it: days as dd/mm/aaaa and times
 * as 14:30, read in the event's own time zone. An all-day event keeps its own days, the last one exclusive as in Google.
 */
export type EventDraft = {
  calendarId: string; title: string; description: string; location: string; allDay: boolean;
  startDay: string; startTime: string; endDay: string; endTime: string;
  startDate: string; endDate: string; timeZone: string;
  recurrence: string; attendees: string; addMeet: boolean; scope: EventScope;
};

/** What the server takes for an event's fields (k5_calendar_create_event and the changes of k5_calendar_update_event). */
export type EventFields = {
  title: string; description: string; location: string; allDay: boolean;
  startsAt: string | null; endsAt: string | null; startDate: string | null; endDate: string | null;
  timeZone: string; recurrence: string[]; attendees: { email: string; optional: boolean }[];
};

const DAY_MS = 86_400_000;
const CHANGED_KEYS = ['title', 'description', 'location', 'allDay', 'startsAt', 'endsAt', 'startDate', 'endDate', 'timeZone', 'recurrence', 'attendees'] as const;

const phoneZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** The web's zone for an event of `calendarId`: its own, the phone's when it names a region, the calendar's, or the default. */
export const eventZone = (calendars: Calendar[], calendarId: string, own?: string | null) =>
  googleEventZone({ event: own, device: phoneZone(), calendar: calendars.find(item => item.id === calendarId)?.timeZone });

export function validZone(zone: string) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return Boolean(zone.trim());
  } catch {
    return false;
  }
}

/** The wall clock of `ms` in `zone`, to the minute, written as if it were UTC. */
function wallClock(ms: number, zone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date(ms));
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find(item => item.type === type)?.value);
  return Date.UTC(part('year'), part('month') - 1, part('day'), part('hour') % 24, part('minute'));
}

const offsetAt = (ms: number, zone: string) => wallClock(ms, zone) - Math.floor(ms / 60_000) * 60_000;

/**
 * "2026-11-18" at "14:30" in `zone` as an instant, or null when that clock time does not happen there or happens
 * twice (a daylight-saving change), as the web's Temporal with `disambiguation: 'reject'`.
 */
export function zonedInstant(day: string, time: string, zone: string) {
  const clock = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!clock || Number(clock[1]) > 23 || Number(clock[2]) > 59) return null;
  const [year, month, date] = day.split('-').map(Number);
  const wall = Date.UTC(year, month - 1, date, Number(clock[1]), Number(clock[2]));
  const offsets = new Set([offsetAt(wall - DAY_MS, zone), offsetAt(wall + DAY_MS, zone)]);
  const matches = new Set([...offsets].map(offset => wall - offset).filter(ms => wallClock(ms, zone) === wall));
  return matches.size === 1 ? new Date([...matches][0]).toISOString() : null;
}

/** An instant as its day (dd/mm/aaaa) and time (14:30) in `zone`. */
function wallOf(instant: string | null, zone: string) {
  if (!instant) return { day: '', time: '' };
  const wall = new Date(wallClock(Date.parse(instant), zone)).toISOString();
  return { day: typedDate(wall.slice(0, 10)), time: wall.slice(11, 16) };
}

const nextDay = (day: string) => {
  const [year, month, date] = day.split('-').map(Number);
  return localDate(new Date(year, month - 1, date + 1));
};

export function blankDraft(day: string, calendarId: string, calendars: Calendar[]): EventDraft {
  const typed = typedDate(day);
  return {
    calendarId, title: '', description: '', location: '', allDay: false,
    startDay: typed, startTime: '09:00', endDay: typed, endTime: '10:00', startDate: typed, endDate: typedDate(nextDay(day)),
    timeZone: eventZone(calendars, calendarId), recurrence: '', attendees: '', addMeet: false, scope: 'series',
  };
}

export function draftOf(event: PersonalEvent, calendars: Calendar[]): EventDraft {
  const zone = eventZone(calendars, event.calendarId, event.timeZone);
  const start = wallOf(event.startsAt, zone);
  const end = wallOf(event.endsAt, zone);
  // A timed event made all-day starts from its own day, as a person would expect; the web leaves those fields empty.
  const startDate = event.startDate ? typedDate(event.startDate) : start.day;
  const endDate = event.endDate ? typedDate(event.endDate) : start.day ? typedDate(nextDay(civilDate(start.day)!)) : '';
  return {
    calendarId: event.calendarId, title: event.title, description: event.description, location: event.location, allDay: event.allDay,
    startDay: start.day, startTime: start.time, endDay: end.day || start.day, endTime: end.time,
    startDate, endDate, timeZone: zone, recurrence: event.recurrence.join('\n'),
    attendees: guestsOf(event).map(item => item.email).join(', '), addMeet: false,
    scope: event.recurring && event.occurrenceStart ? 'occurrence' : 'series',
  };
}

/** The guests a person invited: the account itself and the organizer are not theirs to change. */
const guestsOf = (event: PersonalEvent) => event.attendees.filter(item => !item.self && !item.organizer);

const lines = (value: string) => value.split(/[\r\n]+/).map(item => item.trim()).filter(Boolean);
const emails = (value: string) => value.split(/[;,\n]+/).map(item => item.trim()).filter(Boolean).map(email => ({ email, optional: false }));

/** The fields to send, or the sentence that says what to fix. */
export function fieldsOf(draft: EventDraft): EventFields | string {
  const title = draft.title.trim();
  if (!title) return 'Informe o título do evento.';
  const timeZone = draft.timeZone.trim();
  if (!validZone(timeZone)) return 'Informe um fuso horário IANA válido, como America/Sao_Paulo.';
  const base = { title, description: draft.description, location: draft.location, allDay: draft.allDay, timeZone, recurrence: lines(draft.recurrence), attendees: emails(draft.attendees) };
  if (draft.allDay) {
    const startDate = civilDate(draft.startDate);
    const endDate = civilDate(draft.endDate);
    if (!startDate || !endDate) return 'Informe os dias como dd/mm/aaaa.';
    if (endDate <= startDate) return 'O dia final (exclusivo) deve ser posterior ao dia inicial.';
    return { ...base, startsAt: null, endsAt: null, startDate, endDate };
  }
  const startDay = civilDate(draft.startDay);
  const endDay = civilDate(draft.endDay);
  if (!startDay || !endDay) return 'Informe os dias como dd/mm/aaaa.';
  if (!/^\d{1,2}:\d{2}$/.test(draft.startTime.trim()) || !/^\d{1,2}:\d{2}$/.test(draft.endTime.trim())) return 'Informe os horários como 09:00.';
  const startsAt = zonedInstant(startDay, draft.startTime, timeZone);
  const endsAt = zonedInstant(endDay, draft.endTime, timeZone);
  if (!startsAt || !endsAt) return 'Horário inexistente ou ambíguo neste fuso. Confira início e fim.';
  if (Date.parse(endsAt) <= Date.parse(startsAt)) return 'O fim do evento deve ser posterior ao início.';
  return { ...base, startsAt, endsAt, startDate: null, endDate: null };
}

/**
 * Only what changed, as the web: the same instant written another way, the default zone on a zoneless event, the same
 * minute the draft showed (its seconds dropped) and the guests already invited, with their own optional flag, are not changes.
 */
export function changesOf(event: PersonalEvent, fields: EventFields, calendars: Calendar[]) {
  const changes: Partial<EventFields> = {};
  const guests = guestsOf(event).map(item => ({ email: item.email, optional: item.optional }));
  const invited = (email: string) => guests.find(item => item.email.toLowerCase() === email.toLowerCase());
  for (const key of CHANGED_KEYS) {
    const before = key === 'attendees' ? guests : event[key];
    const after = key === 'attendees' ? fields.attendees.map(item => ({ ...item, optional: invited(item.email)?.optional ?? item.optional })) : fields[key];
    const sameInstant = (key === 'startsAt' || key === 'endsAt') && typeof before === 'string' && typeof after === 'string'
      && [Date.parse(before), Math.floor(Date.parse(before) / 60_000) * 60_000].includes(Date.parse(after));
    const sameZone = key === 'timeZone' && !event.timeZone && after === eventZone(calendars, event.calendarId);
    if (!sameInstant && !sameZone && JSON.stringify(after) !== JSON.stringify(before)) Object.assign(changes, { [key]: after });
  }
  return changes;
}

/** The occurrence a change of one or the following occurrences names, as the web sends it. */
export const occurrenceOf = (event: PersonalEvent, scope: EventScope) =>
  (scope === 'series' ? {} : { occurrenceStart: event.occurrenceStart || event.startsAt || event.startDate || undefined });

/** The calendars a new event can go to: chosen for the Lume and not read-only. */
export const writableCalendars = (calendars: Calendar[]) => calendars.filter(item => item.selected && !item.readOnly);

export const getEvent = async (eventId: string, occurrenceStart?: string | null) =>
  (await googleCall<{ event: PersonalEvent }>('event', { eventId, ...(occurrenceStart ? { occurrenceStart } : {}) })).event;

export type EventWrite = { operation: GoogleOperationState };

/** The web's notice after a write: done, or the Lume still checking with Google whether it happened. */
export const writeNotice = (result: EventWrite, done: string, checking = 'O Lume está verificando o resultado no Google.') =>
  (result.operation.status === 'succeeded' ? done : checking);
