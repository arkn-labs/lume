import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import type { PersonalEvent } from '@k5/contracts/google';

// google-event.ts reaches the server through ./google (React Native); the logic under test never calls it.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === './google' && context.parentURL?.endsWith('/google-event.ts')) return { url: 'data:text/javascript,export const googleCall = () => {};', shortCircuit: true };
    return next(/^\.\.?\/[^.]+$/.test(specifier) ? `${specifier}.ts` : specifier, context);
  },
});
const { changesOf, draftOf, fieldsOf } = await import('../src/lib/google-event.ts');

const event = (changes: Partial<PersonalEvent> = {}): PersonalEvent => ({
  id: 'evt', occurrenceStart: null, calendarId: 'primary', calendarName: 'Agenda', readOnly: false,
  title: 'Audiência', description: '', location: '', allDay: false,
  startsAt: '2026-11-18T14:30:45Z', endsAt: '2026-11-18T15:30:00.500Z', startDate: null, endDate: null,
  timeZone: 'UTC', recurring: false, recurrence: [], attendees: [], organizerEmail: null, selfResponse: null,
  meetingUrl: null, htmlLink: null, status: 'confirmed', syncState: 'synced', syncError: null, shareId: null, version: 1,
  ...changes,
});
const guest = (email: string, optional: boolean) => ({ email, name: null, responseStatus: 'needsAction' as const, optional, organizer: false, self: false });

const changesAfter = (original: PersonalEvent, edit: (draft: ReturnType<typeof draftOf>) => ReturnType<typeof draftOf>) => {
  const fields = fieldsOf(edit(draftOf(original, [])));
  assert.notEqual(typeof fields, 'string');
  return changesOf(original, fields as Exclude<typeof fields, string>, []);
};

test('a title-only edit keeps the instants that carry seconds', () => {
  assert.deepEqual(changesAfter(event(), draft => ({ ...draft, title: 'Audiência remarcada' })), { title: 'Audiência remarcada' });
});

test('a changed time still goes out', () => {
  assert.deepEqual(changesAfter(event(), draft => ({ ...draft, startTime: '14:00' })), { startsAt: '2026-11-18T14:00:00.000Z' });
});

test('a title-only edit keeps each guest and their optional flag', () => {
  const original = event({ attendees: [guest('ana@example.com', true), guest('bia@example.com', false)] });
  assert.deepEqual(changesAfter(original, draft => ({ ...draft, title: 'Reunião' })), { title: 'Reunião' });
});

test('a new guest is required; the guests already invited keep their flag', () => {
  const original = event({ attendees: [guest('ana@example.com', true)] });
  assert.deepEqual(changesAfter(original, draft => ({ ...draft, attendees: `${draft.attendees}, caio@example.com` })), {
    attendees: [{ email: 'ana@example.com', optional: true }, { email: 'caio@example.com', optional: false }],
  });
});
