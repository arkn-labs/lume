import { requirePlatformRequest } from "@/lib/platform";
import { platformErrorResponse } from "@/lib/platform-core";
import { agentTraceEventData } from "@/lib/agent-traces";

type Context = { params: Promise<{ id: string; seq: string }> };
const noStore = { "Cache-Control": "private, no-store" };

export async function GET(request: Request, context: Context) {
  try {
    const { db } = await requirePlatformRequest(request);
    const { id, seq: rawSeq } = await context.params;
    if (!/^\d+$/.test(rawSeq)) {
      return Response.json({ error: "Evento inválido." }, { status: 400, headers: noStore });
    }
    const seq = Number(rawSeq);
    if (!Number.isSafeInteger(seq) || seq < 0) {
      return Response.json({ error: "Evento inválido." }, { status: 400, headers: noStore });
    }
    const data = await agentTraceEventData(db, id, seq);
    if (data === null) {
      return Response.json({ error: "Evento não encontrado." }, { status: 404, headers: noStore });
    }
    return Response.json({ data }, { headers: noStore });
  } catch (error) {
    return platformErrorResponse(error);
  }
}
