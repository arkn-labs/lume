import 'server-only';
import { database } from '@/lib/database';
import { assertCapabilityAllowed, type WorkspaceContext } from '@/lib/application/context';
import { CapabilityError } from '@/lib/capabilities/errors';
import { clientHref, envelopeHref } from '@k5/contracts/office-routes';
import {
  PORTAL_OVERVIEW_DEFAULT_DAYS,
  PORTAL_OVERVIEW_MAX_LIMIT,
  portalClientIdsInput,
  portalClientStatusesDto,
  portalOverviewDto,
  portalOverviewQueryInput,
  type PortalClientState,
  type PortalClientStatuses,
  type PortalOverview,
  type PortalOverviewItem,
  type PortalOverviewQuery,
} from './overview-contracts';

type PortalTab = 'acesso' | 'documentos' | 'mensagens' | 'pendencias';

type PendingEnvelopeRow = {
  id: string;
  client_id: string;
  client_name: string;
  title: string;
  sent_at: string;
  expires_at: string | null;
  signer_count: number;
  signed_count: number;
  waiting_days: number;
  total_count: number;
};

type CompletedEnvelopeRow = {
  id: string;
  client_id: string;
  client_name: string;
  title: string;
  completed_at: string;
  signer_count: number;
  total_count: number;
};

type PendingSignatureRow = {
  id: string;
  client_id: string;
  client_name: string;
  file_id: string;
  file_name: string;
  title: string;
  requested_at: string;
  first_viewed_at: string | null;
  waiting_hours: number;
  waiting_days: number;
  total_count: number;
};

type SignedSignatureRow = {
  id: string;
  client_id: string;
  client_name: string;
  file_id: string;
  file_name: string;
  title: string;
  requested_at: string;
  signed_at: string;
  signer_name: string;
  total_count: number;
};

type OverdueTaskRow = {
  id: string;
  client_id: string;
  client_name: string;
  title: string;
  due_on: string;
  overdue_days: number;
  created_at: string;
  wants_file: boolean;
  total_count: number;
};

type CompletedTaskRow = {
  id: string;
  client_id: string;
  client_name: string;
  title: string;
  due_on: string | null;
  created_at: string;
  done_at: string;
  total_count: number;
};

type UploadedFileRow = {
  id: string;
  client_id: string;
  client_name: string;
  name: string;
  kind: 'upload' | 'proof';
  mime_type: string;
  byte_size: number;
  created_at: string;
  installment_id: string | null;
  task_id: string | null;
  total_count: number;
};

type UnreadMessageRow = {
  client_id: string;
  client_name: string;
  unread_count: number;
  latest_message_at: string;
  oldest_unread_at: string;
  latest_id: string;
  latest_body: string;
  total_clients: number;
  total_messages: number;
};

type ClientStatusRow = {
  client_id: string;
  portal_state: PortalClientState;
  last_access_at: string | null;
  pending_signatures: number;
  overdue_tasks: number;
  unread_messages: number;
};

const portalTabHref = (clientId: string, tab: PortalTab) => `${clientHref(clientId)}?portal=${tab}`;

function messagePreview(body: string): string {
  const collapsed = body.replace(/\s+/g, ' ').trim();
  return collapsed.length > 140 ? `${collapsed.slice(0, 139).trimEnd()}…` : collapsed;
}

/** Office-wide portal reads follow the same owner-only rule as `requirePortalStaff`: no shared-case guests. */
async function requirePortalOverviewStaff(context: WorkspaceContext) {
  context = await assertCapabilityAllowed(context, 'k5_crm_list_clients');
  if (context.caseScope) throw new CapabilityError('FORBIDDEN', 'Esta operação exige acesso ao escritório.');
  return context;
}

/**
 * Aggregate view of everything in the client portal that needs the office's attention across all
 * clients: unread messages, overdue tasks, pending signatures, plus recent client activity
 * (signed documents, completed tasks, uploaded files and payment receipts) since `since`.
 */
export async function officePortalOverview(context: WorkspaceContext, rawOptions: PortalOverviewQuery = {}): Promise<PortalOverview> {
  const input = portalOverviewQueryInput.parse(rawOptions);
  context = await requirePortalOverviewStaff(context);

  const now = new Date();
  const generatedAt = now.toISOString();
  const since = input.since ?? new Date(now.getTime() - PORTAL_OVERVIEW_DEFAULT_DAYS * 86_400_000).toISOString();
  const limit = input.limit ?? PORTAL_OVERVIEW_MAX_LIMIT;
  const officeId = context.officeId;

  const [pendingSignatures, signedSignatures, overdueTasks, completedTasks, uploadedFiles, unreadMessages, pendingEnvelopes, completedEnvelopes] = await Promise.all([
    database.prepare(`SELECT
        r.id,
        r.client_id,
        c.name AS client_name,
        r.file_id,
        f.name AS file_name,
        r.title,
        r.requested_at,
        r.first_viewed_at,
        GREATEST(0, floor(extract(epoch FROM (clock_timestamp() - r.requested_at)) / 3600))::int AS waiting_hours,
        GREATEST(0, floor(extract(epoch FROM (clock_timestamp() - r.requested_at)) / 86400))::int AS waiting_days,
        count(*) OVER ()::int AS total_count
      FROM portal_signature_request r
      JOIN crm_client c ON c.office_id = r.office_id AND c.id = r.client_id
      JOIN client_portal_file f ON f.office_id = r.office_id AND f.id = r.file_id
      WHERE r.office_id = ? AND r.state = 'pending' AND f.revoked_at IS NULL
      ORDER BY r.requested_at ASC, r.id ASC
      LIMIT ?`).all<PendingSignatureRow>(officeId, limit),

    database.prepare(`SELECT
        r.id,
        r.client_id,
        c.name AS client_name,
        r.file_id,
        f.name AS file_name,
        r.title,
        r.requested_at,
        r.signed_at,
        r.signer_name,
        count(*) OVER ()::int AS total_count
      FROM portal_signature_request r
      JOIN crm_client c ON c.office_id = r.office_id AND c.id = r.client_id
      JOIN client_portal_file f ON f.office_id = r.office_id AND f.id = r.file_id
      WHERE r.office_id = ? AND r.state = 'signed' AND r.signed_at >= ?::timestamptz
      ORDER BY r.signed_at DESC, r.id DESC
      LIMIT ?`).all<SignedSignatureRow>(officeId, since, limit),

    database.prepare(`SELECT
        t.id,
        t.client_id,
        c.name AS client_name,
        t.title,
        t.due_on,
        ((CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date - t.due_on)::int AS overdue_days,
        t.created_at,
        t.wants_file,
        count(*) OVER ()::int AS total_count
      FROM portal_task t
      JOIN crm_client c ON c.office_id = t.office_id AND c.id = t.client_id
      WHERE t.office_id = ?
        AND t.state = 'open'
        AND t.due_on IS NOT NULL
        AND t.due_on < (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date
      ORDER BY t.due_on ASC, t.created_at ASC, t.id ASC
      LIMIT ?`).all<OverdueTaskRow>(officeId, limit),

    database.prepare(`SELECT
        t.id,
        t.client_id,
        c.name AS client_name,
        t.title,
        t.due_on,
        t.created_at,
        t.done_at,
        count(*) OVER ()::int AS total_count
      FROM portal_task t
      JOIN crm_client c ON c.office_id = t.office_id AND c.id = t.client_id
      WHERE t.office_id = ?
        AND t.state = 'done'
        AND t.done_at >= ?::timestamptz
      ORDER BY t.done_at DESC, t.id DESC
      LIMIT ?`).all<CompletedTaskRow>(officeId, since, limit),

    database.prepare(`SELECT
        f.id,
        f.client_id,
        c.name AS client_name,
        f.name,
        f.kind,
        f.mime_type,
        f.byte_size,
        f.created_at,
        f.installment_id,
        f.task_id,
        count(*) OVER ()::int AS total_count
      FROM client_portal_file f
      JOIN crm_client c ON c.office_id = f.office_id AND c.id = f.client_id
      WHERE f.office_id = ?
        AND f.kind IN ('upload', 'proof')
        AND f.revoked_at IS NULL
        AND f.created_at >= ?::timestamptz
      ORDER BY f.created_at DESC, f.id DESC
      LIMIT ?`).all<UploadedFileRow>(officeId, since, limit),

    database.prepare(`WITH unread AS (
        SELECT
          m.client_id,
          c.name AS client_name,
          count(*)::int AS unread_count,
          max(m.created_at) AS latest_message_at,
          min(m.created_at) AS oldest_unread_at,
          (array_agg(m.id ORDER BY m.created_at DESC, m.id DESC))[1] AS latest_id,
          (array_agg(m.body ORDER BY m.created_at DESC, m.id DESC))[1] AS latest_body
        FROM portal_message m
        JOIN crm_client c ON c.office_id = m.office_id AND c.id = m.client_id
        WHERE m.office_id = ? AND m.sender_kind = 'client' AND m.read_at IS NULL
        GROUP BY m.client_id, c.name
      )
      SELECT
        client_id,
        client_name,
        unread_count,
        latest_message_at,
        oldest_unread_at,
        latest_id,
        latest_body,
        count(*) OVER ()::int AS total_clients,
        sum(unread_count) OVER ()::int AS total_messages
      FROM unread
      ORDER BY latest_message_at DESC, client_id ASC
      LIMIT ?`).all<UnreadMessageRow>(officeId, limit),

    // Signature envelopes (B3) waiting on their signers, the oldest first, and those completed lately.
    database.prepare(`SELECT
        e.id,
        e.client_id,
        c.name AS client_name,
        e.title,
        e.sent_at,
        e.expires_at,
        (SELECT count(*)::int FROM sign_signer s WHERE s.office_id = e.office_id AND s.envelope_id = e.id) AS signer_count,
        (SELECT count(*)::int FROM sign_signer s WHERE s.office_id = e.office_id AND s.envelope_id = e.id AND s.status = 'signed') AS signed_count,
        GREATEST(0, floor(extract(epoch FROM (clock_timestamp() - e.sent_at)) / 86400))::int AS waiting_days,
        count(*) OVER ()::int AS total_count
      FROM sign_envelope e
      JOIN crm_client c ON c.office_id = e.office_id AND c.id = e.client_id
      WHERE e.office_id = ? AND e.deleted_at IS NULL AND e.status IN ('sent', 'in_progress') AND e.sent_at IS NOT NULL
      ORDER BY e.sent_at ASC, e.id ASC
      LIMIT ?`).all<PendingEnvelopeRow>(officeId, limit),

    database.prepare(`SELECT
        e.id,
        e.client_id,
        c.name AS client_name,
        e.title,
        e.completed_at,
        (SELECT count(*)::int FROM sign_signer s WHERE s.office_id = e.office_id AND s.envelope_id = e.id) AS signer_count,
        count(*) OVER ()::int AS total_count
      FROM sign_envelope e
      JOIN crm_client c ON c.office_id = e.office_id AND c.id = e.client_id
      WHERE e.office_id = ? AND e.deleted_at IS NULL AND e.status = 'completed' AND e.completed_at >= ?::timestamptz
      ORDER BY e.completed_at DESC, e.id DESC
      LIMIT ?`).all<CompletedEnvelopeRow>(officeId, since, limit),
  ]);

  const unreadItems: PortalOverviewItem[] = unreadMessages.map(row => ({
    id: row.latest_id,
    kind: 'message_unread',
    clientId: row.client_id,
    clientName: row.client_name,
    title: messagePreview(row.latest_body),
    occurredAt: row.latest_message_at,
    unreadCount: row.unread_count,
    latestMessageAt: row.latest_message_at,
    oldestUnreadAt: row.oldest_unread_at,
    href: portalTabHref(row.client_id, 'mensagens'),
  }));

  const overdueItems: PortalOverviewItem[] = overdueTasks.map(row => ({
    id: row.id,
    kind: 'task_overdue',
    clientId: row.client_id,
    clientName: row.client_name,
    title: row.title,
    occurredAt: row.created_at,
    dueOn: row.due_on,
    overdueDays: row.overdue_days,
    createdAt: row.created_at,
    wantsFile: Boolean(row.wants_file),
    href: portalTabHref(row.client_id, 'pendencias'),
  }));

  const pendingSignatureItems: PortalOverviewItem[] = pendingSignatures.map(row => ({
    id: row.id,
    kind: 'signature_pending',
    clientId: row.client_id,
    clientName: row.client_name,
    title: row.title,
    occurredAt: row.requested_at,
    fileId: row.file_id,
    fileName: row.file_name,
    requestedAt: row.requested_at,
    firstViewedAt: row.first_viewed_at,
    viewed: row.first_viewed_at !== null,
    waitingHours: row.waiting_hours,
    waitingDays: row.waiting_days,
    href: portalTabHref(row.client_id, 'documentos'),
  }));

  const pendingEnvelopeItems: PortalOverviewItem[] = pendingEnvelopes.map(row => ({
    id: row.id,
    kind: 'envelope_pending',
    clientId: row.client_id,
    clientName: row.client_name,
    title: row.title,
    occurredAt: row.sent_at,
    sentAt: row.sent_at,
    expiresAt: row.expires_at,
    signerCount: row.signer_count,
    signedCount: row.signed_count,
    waitingDays: row.waiting_days,
    href: envelopeHref(row.client_id, row.id),
  }));

  const recentActivity: PortalOverviewItem[] = [
    ...uploadedFiles.map(row => ({
      id: row.id,
      kind: 'file_uploaded' as const,
      clientId: row.client_id,
      clientName: row.client_name,
      title: row.name,
      occurredAt: row.created_at,
      fileKind: row.kind,
      mimeType: row.mime_type,
      byteSize: row.byte_size,
      uploadedAt: row.created_at,
      installmentId: row.installment_id,
      taskId: row.task_id,
      href: portalTabHref(row.client_id, 'documentos'),
    })),
    ...completedTasks.map(row => ({
      id: row.id,
      kind: 'task_completed' as const,
      clientId: row.client_id,
      clientName: row.client_name,
      title: row.title,
      occurredAt: row.done_at,
      dueOn: row.due_on,
      createdAt: row.created_at,
      doneAt: row.done_at,
      href: portalTabHref(row.client_id, 'pendencias'),
    })),
    ...signedSignatures.map(row => ({
      id: row.id,
      kind: 'signature_signed' as const,
      clientId: row.client_id,
      clientName: row.client_name,
      title: row.title,
      occurredAt: row.signed_at,
      fileId: row.file_id,
      fileName: row.file_name,
      requestedAt: row.requested_at,
      signedAt: row.signed_at,
      signerName: row.signer_name,
      href: portalTabHref(row.client_id, 'documentos'),
    })),
    ...completedEnvelopes.map(row => ({
      id: row.id,
      kind: 'envelope_completed' as const,
      clientId: row.client_id,
      clientName: row.client_name,
      title: row.title,
      occurredAt: row.completed_at,
      completedAt: row.completed_at,
      signerCount: row.signer_count,
      href: envelopeHref(row.client_id, row.id),
    })),
  ].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt) || a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id));

  // Unread client messages, overdue tasks and pending signatures always come before recent activity.
  const items = [...unreadItems, ...overdueItems, ...pendingSignatureItems, ...pendingEnvelopeItems, ...recentActivity].slice(0, limit);

  const totals = {
    pendingSignatures: (pendingSignatures[0]?.total_count ?? 0) + (pendingEnvelopes[0]?.total_count ?? 0),
    signedSignatures: (signedSignatures[0]?.total_count ?? 0) + (completedEnvelopes[0]?.total_count ?? 0),
    overdueTasks: overdueTasks[0]?.total_count ?? 0,
    completedTasks: completedTasks[0]?.total_count ?? 0,
    uploadedFiles: uploadedFiles[0]?.total_count ?? 0,
    unreadMessages: unreadMessages[0]?.total_messages ?? 0,
    unreadMessageClients: unreadMessages[0]?.total_clients ?? 0,
    totalItems:
      (pendingSignatures[0]?.total_count ?? 0) +
      (pendingEnvelopes[0]?.total_count ?? 0) +
      (signedSignatures[0]?.total_count ?? 0) +
      (completedEnvelopes[0]?.total_count ?? 0) +
      (overdueTasks[0]?.total_count ?? 0) +
      (completedTasks[0]?.total_count ?? 0) +
      (uploadedFiles[0]?.total_count ?? 0) +
      (unreadMessages[0]?.total_clients ?? 0),
  };

  return portalOverviewDto.parse({
    generatedAt,
    since,
    limit,
    truncated: totals.totalItems > items.length,
    totals,
    items,
  });
}

/**
 * Compact per-client portal summary for the clients list: portal state and counts of pending
 * signatures, overdue tasks and unread client messages in a single office-scoped query.
 * Clients outside the office are silently omitted.
 */
export async function officePortalClientStatuses(
  context: WorkspaceContext,
  rawClientIds?: readonly string[],
): Promise<PortalClientStatuses> {
  const clientIds = rawClientIds === undefined ? undefined : [...new Set(portalClientIdsInput.parse(rawClientIds))];
  context = await requirePortalOverviewStaff(context);

  if (clientIds && clientIds.length === 0) {
    return portalClientStatusesDto.parse({ clients: [] });
  }

  const officeId = context.officeId;
  const filterByIds = clientIds !== undefined;
  const params: unknown[] = filterByIds
    ? [officeId, clientIds, officeId, officeId, officeId, officeId, officeId]
    : [officeId, officeId, officeId, officeId, officeId, officeId];

  const rows = await database.prepare(`WITH target AS (
      SELECT c.id AS client_id
      FROM crm_client c
      WHERE c.office_id = ?${filterByIds ? ' AND c.id = ANY(?::text[])' : ''}
    ),
    sig AS (
      SELECT client_id, count(*)::int AS n FROM (
        SELECT r.client_id
        FROM portal_signature_request r
        JOIN target t ON t.client_id = r.client_id
        JOIN client_portal_file f ON f.office_id = r.office_id AND f.id = r.file_id
        WHERE r.office_id = ? AND r.state = 'pending' AND f.revoked_at IS NULL
        UNION ALL
        SELECT e.client_id
        FROM sign_envelope e
        JOIN target t ON t.client_id = e.client_id
        WHERE e.office_id = ? AND e.deleted_at IS NULL AND e.status IN ('sent', 'in_progress')
      ) waiting
      GROUP BY client_id
    ),
    task AS (
      SELECT pt.client_id, count(*)::int AS n
      FROM portal_task pt
      JOIN target t ON t.client_id = pt.client_id
      WHERE pt.office_id = ?
        AND pt.state = 'open'
        AND pt.due_on IS NOT NULL
        AND pt.due_on < (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date
      GROUP BY pt.client_id
    ),
    msg AS (
      SELECT m.client_id, count(*)::int AS n
      FROM portal_message m
      JOIN target t ON t.client_id = m.client_id
      WHERE m.office_id = ?
        AND m.sender_kind = 'client'
        AND m.read_at IS NULL
      GROUP BY m.client_id
    )
    SELECT
      t.client_id,
      CASE
        WHEN a.id IS NULL THEN 'none'
        WHEN a.revoked_at IS NOT NULL THEN 'revoked'
        WHEN a.accepted_at IS NOT NULL THEN 'active'
        WHEN a.expires_at <= CURRENT_TIMESTAMP THEN 'expired'
        ELSE 'invited'
      END AS portal_state,
      a.last_access_at,
      COALESCE(sig.n, 0)::int AS pending_signatures,
      COALESCE(task.n, 0)::int AS overdue_tasks,
      COALESCE(msg.n, 0)::int AS unread_messages
    FROM target t
    LEFT JOIN client_portal_access a ON a.office_id = ? AND a.client_id = t.client_id
    LEFT JOIN sig ON sig.client_id = t.client_id
    LEFT JOIN task ON task.client_id = t.client_id
    LEFT JOIN msg ON msg.client_id = t.client_id
    ORDER BY t.client_id ASC`).all<ClientStatusRow>(...params);

  return portalClientStatusesDto.parse({
    clients: rows.map(row => ({
      clientId: row.client_id,
      portalState: row.portal_state,
      lastAccessAt: row.last_access_at,
      pendingSignatures: row.pending_signatures,
      overdueTasks: row.overdue_tasks,
      unreadMessages: row.unread_messages,
    })),
  });
}
