import { z } from 'zod';

/*
 * Contracts for the lawyer-side portal overview: what across all clients currently needs the
 * office's attention (pending signatures, recent signatures, overdue or recently completed tasks,
 * recent client uploads/receipts and unread client messages) plus compact per-client status for
 * the clients list.
 */
const id = z.string().uuid();
const instant = z.iso.datetime({ offset: true });
const clientId = z.string().min(1).max(64);

export const PORTAL_OVERVIEW_DEFAULT_DAYS = 7;
export const PORTAL_OVERVIEW_MAX_LIMIT = 50;
export const PORTAL_CLIENT_STATUS_MAX_IDS = 200;

export const portalOverviewQueryInput = z.object({
  since: instant.optional(),
  limit: z.number().int().min(1).max(PORTAL_OVERVIEW_MAX_LIMIT).optional(),
});

export const portalClientIdsInput = z.array(clientId).max(PORTAL_CLIENT_STATUS_MAX_IDS);

export const portalOverviewItemKinds = [
  'signature_pending',
  'signature_signed',
  'task_overdue',
  'task_completed',
  'file_uploaded',
  'message_unread',
  'envelope_pending',
  'envelope_completed',
] as const;

export const portalOverviewItemKindDto = z.enum(portalOverviewItemKinds);

const overviewItemBase = {
  id: z.string(),
  clientId,
  clientName: z.string(),
  title: z.string(),
  occurredAt: instant,
  href: z.string(),
};

export const portalOverviewSignaturePendingItemDto = z.object({
  ...overviewItemBase,
  kind: z.literal('signature_pending'),
  fileId: id,
  fileName: z.string(),
  requestedAt: instant,
  firstViewedAt: instant.nullable(),
  viewed: z.boolean(),
  waitingHours: z.number().int().nonnegative(),
  waitingDays: z.number().int().nonnegative(),
});

export const portalOverviewSignatureSignedItemDto = z.object({
  ...overviewItemBase,
  kind: z.literal('signature_signed'),
  fileId: id,
  fileName: z.string(),
  requestedAt: instant,
  signedAt: instant,
  signerName: z.string(),
});

export const portalOverviewTaskOverdueItemDto = z.object({
  ...overviewItemBase,
  kind: z.literal('task_overdue'),
  dueOn: z.iso.date(),
  overdueDays: z.number().int().positive(),
  createdAt: instant,
  wantsFile: z.boolean(),
});

export const portalOverviewTaskCompletedItemDto = z.object({
  ...overviewItemBase,
  kind: z.literal('task_completed'),
  dueOn: z.iso.date().nullable(),
  createdAt: instant,
  doneAt: instant,
});

export const portalOverviewFileUploadedItemDto = z.object({
  ...overviewItemBase,
  kind: z.literal('file_uploaded'),
  fileKind: z.enum(['upload', 'proof']),
  mimeType: z.string(),
  byteSize: z.number().int().nonnegative(),
  uploadedAt: instant,
  installmentId: z.string().nullable(),
  taskId: id.nullable(),
});

export const portalOverviewMessageUnreadItemDto = z.object({
  ...overviewItemBase,
  kind: z.literal('message_unread'),
  unreadCount: z.number().int().positive(),
  latestMessageAt: instant,
  oldestUnreadAt: instant,
});

/** A signature envelope (B3) still with its signers: sent, or signed by some of them. */
export const portalOverviewEnvelopePendingItemDto = z.object({
  ...overviewItemBase,
  kind: z.literal('envelope_pending'),
  sentAt: instant,
  expiresAt: instant.nullable(),
  signerCount: z.number().int().nonnegative(),
  signedCount: z.number().int().nonnegative(),
  waitingDays: z.number().int().nonnegative(),
});

export const portalOverviewEnvelopeCompletedItemDto = z.object({
  ...overviewItemBase,
  kind: z.literal('envelope_completed'),
  completedAt: instant,
  signerCount: z.number().int().nonnegative(),
});

export const portalOverviewItemDto = z.discriminatedUnion('kind', [
  portalOverviewEnvelopePendingItemDto,
  portalOverviewEnvelopeCompletedItemDto,
  portalOverviewSignaturePendingItemDto,
  portalOverviewSignatureSignedItemDto,
  portalOverviewTaskOverdueItemDto,
  portalOverviewTaskCompletedItemDto,
  portalOverviewFileUploadedItemDto,
  portalOverviewMessageUnreadItemDto,
]);

export const portalOverviewTotalsDto = z.object({
  pendingSignatures: z.number().int().nonnegative(),
  signedSignatures: z.number().int().nonnegative(),
  overdueTasks: z.number().int().nonnegative(),
  completedTasks: z.number().int().nonnegative(),
  uploadedFiles: z.number().int().nonnegative(),
  unreadMessages: z.number().int().nonnegative(),
  unreadMessageClients: z.number().int().nonnegative(),
  totalItems: z.number().int().nonnegative(),
});

export const portalOverviewDto = z.object({
  generatedAt: instant,
  since: instant,
  limit: z.number().int().min(1).max(PORTAL_OVERVIEW_MAX_LIMIT),
  truncated: z.boolean(),
  totals: portalOverviewTotalsDto,
  items: z.array(portalOverviewItemDto),
});

export const portalClientStateDto = z.enum(['none', 'invited', 'active', 'expired', 'revoked']);

export const portalClientStatusDto = z.object({
  clientId,
  portalState: portalClientStateDto,
  lastAccessAt: instant.nullable(),
  pendingSignatures: z.number().int().nonnegative(),
  overdueTasks: z.number().int().nonnegative(),
  unreadMessages: z.number().int().nonnegative(),
});

export const portalClientStatusesDto = z.object({
  clients: z.array(portalClientStatusDto),
});

export type PortalOverviewQuery = z.input<typeof portalOverviewQueryInput>;
export type PortalOverviewItemKind = z.output<typeof portalOverviewItemKindDto>;
export type PortalOverviewItem = z.output<typeof portalOverviewItemDto>;
export type PortalOverviewTotals = z.output<typeof portalOverviewTotalsDto>;
export type PortalOverview = z.output<typeof portalOverviewDto>;
export type PortalClientState = z.output<typeof portalClientStateDto>;
export type PortalClientStatus = z.output<typeof portalClientStatusDto>;
export type PortalClientStatuses = z.output<typeof portalClientStatusesDto>;
