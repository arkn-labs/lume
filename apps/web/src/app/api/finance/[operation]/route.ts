import { apiWorkspace, apiError, limitedJson } from '@/lib/workspace-api';
import { workspaceContext, type WorkspaceContext } from '@/lib/application/context';
import { withAuditHeaders } from '@/lib/office-audit/request';
import { getFinanceOverview, getCashflowReport, getDreReport } from '@/lib/finance/reports';
import { listAccounts, createAccount, updateAccount, archiveAccount, listTransfers, createTransfer, cancelTransfer } from '@/lib/finance/accounts';
import { listCategories, createCategory, updateCategory, archiveCategory } from '@/lib/finance/categories';
import {
  listEntries, getEntry, financeOptions, createEntry, updateEntry, settleEntry, reverseSettlement, cancelEntry,
  listRecurrences, updateRecurrence, extendRecurrence, cancelRecurrence,
} from '@/lib/finance/entries';
import { billReimbursement, writeOffReimbursement } from '@/lib/finance/reimbursements';

type Operation = { write: boolean; run: (context: WorkspaceContext, input: never) => Promise<unknown> };

const read = (run: Operation['run']): Operation => ({ write: false, run });
const write = (run: Operation['run']): Operation => ({ write: true, run });

/** Each operation validates its own input with the finance contracts; office and user come from the session. */
const operations: Readonly<Record<string, Operation>> = {
  overview: read(getFinanceOverview), cashflow: read(getCashflowReport), dre: read(getDreReport),
  'list-accounts': read(listAccounts), 'create-account': write(createAccount), 'update-account': write(updateAccount), 'archive-account': write(archiveAccount),
  'list-transfers': read(listTransfers), 'create-transfer': write(createTransfer), 'cancel-transfer': write(cancelTransfer),
  'list-categories': read(listCategories), 'create-category': write(createCategory), 'update-category': write(updateCategory), 'archive-category': write(archiveCategory),
  'list-entries': read(listEntries), 'get-entry': read(getEntry), options: read(financeOptions),
  'create-entry': write(createEntry), 'update-entry': write(updateEntry), 'settle-entry': write(settleEntry),
  'reverse-settlement': write(reverseSettlement), 'cancel-entry': write(cancelEntry),
  'list-recurrences': read(listRecurrences), 'update-recurrence': write(updateRecurrence),
  'extend-recurrence': write(extendRecurrence), 'cancel-recurrence': write(cancelRecurrence),
  'bill-reimbursement': write(billReimbursement), 'write-off-reimbursement': write(writeOffReimbursement),
};

export async function POST(request: Request, { params }: { params: Promise<{ operation: string }> }) {
  const { operation } = await params;
  const entry = Object.hasOwn(operations, operation) ? operations[operation] : undefined;
  if (!entry) return Response.json({ error: 'Operação não encontrada.' }, { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
  try {
    const workspace = await apiWorkspace(request, entry.write);
    const body = (await limitedJson(request).catch(() => ({}))) as Record<string, unknown>;
    const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
    const context: WorkspaceContext = { ...workspaceContext(workspace), signal: request.signal };
    const result = await withAuditHeaders(request.headers, () => entry.run(context, input as never));
    return Response.json(result, { status: entry.write ? 201 : 200, headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    const response = apiError(error);
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  }
}
