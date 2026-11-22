
import { envelopeId } from '@/lib/sign/contracts';
import { deleteSignDraft, editSignEnvelope, getSignEnvelope } from '@/lib/sign/envelopes';
import { officeSignRoute, signJson } from '@/lib/sign/http';
import { limitedJson } from '@/lib/workspace-api';

type Params = { params: Promise<{ envelopeId: string }> };

export function GET(request: Request, { params }: Params) {
  return officeSignRoute(request, false, async context =>
    signJson(await getSignEnvelope(context, envelopeId.parse((await params).envelopeId))));
}

export function PATCH(request: Request, { params }: Params) {
  return officeSignRoute(request, true, async context =>
    signJson(await editSignEnvelope(context, envelopeId.parse((await params).envelopeId), await limitedJson(request))));
}

export function DELETE(request: Request, { params }: Params) {
  return officeSignRoute(request, true, async context =>
    signJson(await deleteSignDraft(context, envelopeId.parse((await params).envelopeId), await limitedJson(request))));
}
