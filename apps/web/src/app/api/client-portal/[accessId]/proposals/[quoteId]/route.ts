import { apiError, limitedJson } from '@/lib/workspace-api';
import { apiClientPortal } from '@/lib/client-portal/http';
import { auditRequestFrom } from '@/lib/office-audit/request';
import { portalProposalAction } from '@/lib/honorarios/negotiation-contracts';
import { acceptProposal, answerProposal, clientProposal, declineProposal } from '@/lib/honorarios/quote-negotiation';

/*
 * A fee proposal in the client's portal. The client comes from the portal session and the access
 * id; the proposal id only names one of those published to that client. The address and the browser
 * of an answer come from the request, as the edge vouches for them, never from the body.
 */
type Params = { params: Promise<{ accessId: string; quoteId: string }> };

export async function GET(request: Request, { params }: Params) {
  try {
    const context = await apiClientPortal(request);
    const { accessId, quoteId } = await params;
    return Response.json(await clientProposal(context, accessId, quoteId), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const context = await apiClientPortal(request, true);
    const { accessId, quoteId } = await params;
    const input = portalProposalAction.parse(await limitedJson(request, 16_384));
    const facts = auditRequestFrom(request.headers);
    if (input.action === 'accept') await acceptProposal(context, accessId, quoteId, input, facts);
    else if (input.action === 'answer') await answerProposal(context, accessId, quoteId, input, facts);
    else await declineProposal(context, accessId, quoteId, input, facts);
    return Response.json(await clientProposal(context, accessId, quoteId), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return apiError(error); }
}
