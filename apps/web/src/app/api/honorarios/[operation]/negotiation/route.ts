import { after } from 'next/server';
import { apiError, apiWorkspace, limitedJson } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import { withAuditHeaders } from '@/lib/office-audit/request';
import { noticeClient } from '@/lib/client-portal/notify';
import { officeNegotiationInput } from '@/lib/honorarios/negotiation-contracts';
import { feeQuoteNegotiation, replyFeeQuote, sendFeeQuote, withdrawFeeQuote } from '@/lib/honorarios/quote-negotiation';

/*
 * A proposal's negotiation with its client, for the office. `[operation]` is the proposal's id, as in
 * the sibling `proposal` route. The office and the person come from the session; writes check the
 * origin. These are the person's own actions: no capability publishes them to the agent.
 */
type Params = { params: Promise<{ operation: string }> };
const headers = { 'Cache-Control': 'private, no-store' };

export async function GET(request: Request, { params }: Params) {
  try {
    const context = workspaceContext(await apiWorkspace(request));
    return Response.json(await feeQuoteNegotiation(context, (await params).operation), { headers });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request, { params }: Params) {
  return withAuditHeaders(request.headers, async () => {
    try {
      const context = workspaceContext(await apiWorkspace(request, true));
      const id = (await params).operation;
      const input = officeNegotiationInput.parse({ ...(await limitedJson(request, 16_384) as object), id });
      const result = input.operation === 'send' ? await sendFeeQuote(context, input)
        : input.operation === 'reply' ? await replyFeeQuote(context, input)
        : await withdrawFeeQuote(context, input);
      // The client hears of it by the portal's e-mail notice, after the answer: a slow mail never holds the screen.
      if (result.notify) after(() => noticeClient(context.officeId, result.clientId, input.operation === 'send' ? 'proposal' : 'proposal-reply', { itemId: result.quoteId }));
      return Response.json(await feeQuoteNegotiation(context, result.quoteId), { headers });
    } catch (error) { return apiError(error); }
  });
}
