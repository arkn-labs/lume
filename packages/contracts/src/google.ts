import { z } from 'zod';

/** What the Google integration answers: the connection, the operations, the calendar's events and Gmail's threads and drafts. The web's capabilities and the app read the same shapes. */
export const googleModuleEnum = z.enum(['gmail', 'calendar', 'drive', 'docs']);
export const googleActionEnum = z.enum(['gmail.draft', 'gmail.modify', 'gmail.send', 'gmail.send_attachments', 'calendar.create', 'calendar.update', 'calendar.cancel', 'calendar.respond', 'docs.edit', 'drive.rename', 'drive.replace', 'drive.share']);
export const operationStatusEnum = z.enum(['pending', 'running', 'succeeded', 'failed', 'unknown']);
export const operationDto = z.object({
  id: z.string(), action: googleActionEnum, status: operationStatusEnum.describe('succeeded: concluída; failed: não aconteceu; unknown: o Sig ainda confere no Google se aconteceu; pending/running: em andamento.'),
  createdAt: z.string(), finishedAt: z.string().nullable(), errorMessage: z.string().nullable(), externalRef: z.string().nullable(),
});
export const googleStatusDto = z.object({
  configured: z.boolean().describe('Falso quando este ambiente não tem cliente OAuth do Google.'),
  connection: z.object({
    email: z.string(), displayName: z.string().nullable(), status: z.enum(['active', 'reauth_required']),
    grantedModules: z.array(googleModuleEnum), connectedAt: z.string(),
  }).nullable(),
  modules: z.array(z.object({ module: googleModuleEnum, label: z.string(), rolledOut: z.boolean(), enabledByOffice: z.boolean(), granted: z.boolean() })),
  pickerAvailable: z.boolean(),
  pushAvailable: z.boolean().describe('Falso quando não há endereço público para avisos do Google Calendar; a agenda sincroniza periodicamente.'),
});
export const calendarDto = z.object({
  id: z.string(), summary: z.string(), timeZone: z.string().nullable(), accessRole: z.string(), readOnly: z.boolean(), primary: z.boolean(),
  selected: z.boolean(), syncState: z.string(), lastSyncedAt: z.string().nullable(), lastError: z.string().nullable(),
});
export const attendeeDto = z.object({
  email: z.string(), name: z.string().nullable(), responseStatus: z.enum(['needsAction', 'declined', 'tentative', 'accepted']),
  optional: z.boolean(), organizer: z.boolean(), self: z.boolean(),
});
export const personalEventDto = z.object({
  id: z.string().describe('Referência do evento na Signum.'),
  occurrenceStart: z.string().nullable().describe('Identifica uma ocorrência de evento recorrente; informe ao editar só esta ocorrência.'),
  calendarId: z.string(), calendarName: z.string(), readOnly: z.boolean(),
  title: z.string(), description: z.string(), location: z.string(),
  allDay: z.boolean(), startsAt: z.string().nullable(), endsAt: z.string().nullable(), startDate: z.string().nullable(), endDate: z.string().nullable(),
  timeZone: z.string().nullable(), recurring: z.boolean(), recurrence: z.array(z.string()),
  attendees: z.array(attendeeDto), organizerEmail: z.string().nullable(), selfResponse: z.string().nullable(),
  meetingUrl: z.string().nullable(), htmlLink: z.string().nullable(), status: z.enum(['confirmed', 'tentative', 'cancelled']),
  syncState: z.enum(['synced', 'pending_push', 'conflict', 'remote_deleted', 'permission_lost', 'failed']), syncError: z.string().nullable(),
  shareId: z.string().nullable(), version: z.number(),
});
export const sharedEventDto = z.object({
  id: z.string(), ownerName: z.string(), mine: z.boolean(), title: z.string(), notes: z.string(), location: z.string(), allDay: z.boolean(),
  startsAt: z.string().nullable(), endsAt: z.string().nullable(), startDate: z.string().nullable(), endDate: z.string().nullable(), version: z.number(),
});
export const threadSummaryDto = z.object({
  id: z.string(), subject: z.string(), snippet: z.string(), from: z.string(), date: z.string().nullable(),
  unread: z.boolean(), messageCount: z.number(), hasAttachments: z.boolean(),
});
export const mailMessageDto = z.object({
  id: z.string(), threadId: z.string(), from: z.string(), to: z.array(z.string()), cc: z.array(z.string()), date: z.string().nullable(), subject: z.string(),
  text: z.string(), html: z.string().nullable().describe('HTML sanitizado; recursos remotos bloqueados.'), remoteContentBlocked: z.boolean(),
  attachments: z.array(z.object({ partId: z.string(), filename: z.string(), mimeType: z.string(), size: z.number(), importable: z.boolean() })),
});
export const draftDto = z.object({
  composeId: z.string().uuid().optional(),
  id: z.string(), threadId: z.string().nullable(), to: z.array(z.string()), cc: z.array(z.string()), bcc: z.array(z.string()),
  subject: z.string(), body: z.string(), replyToMessageId: z.string().nullable(), updatedAt: z.string().nullable(),
  attachments: z.array(z.object({ partId: z.string(), filename: z.string(), mimeType: z.string(), size: z.number() })),
});

export type GoogleStatus = z.infer<typeof googleStatusDto>;
export type GoogleModule = z.infer<typeof googleModuleEnum>;
export type GoogleOperationState = z.infer<typeof operationDto>;
export type Calendar = z.infer<typeof calendarDto>;
export type PersonalEvent = z.infer<typeof personalEventDto>;
export type SharedEvent = z.infer<typeof sharedEventDto>;
export type ThreadSummary = z.infer<typeof threadSummaryDto>;
export type MailMessage = z.infer<typeof mailMessageDto>;
export type Draft = z.infer<typeof draftDto>;
