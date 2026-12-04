import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminCanvas } from '@/components/admin/admin-canvas';
import { officePage } from '@/components/lume/canvas-leaf';
import { ArrowSquareOutIcon, WarningCircleIcon } from "@/components/ui/icons";
import { requirePlatformPage } from "@/lib/platform";
import { agentTraceDetailSummary, sentryTraceUrl } from "@/lib/agent-traces";
import { traceStatusLabels } from "@/lib/agent-trace-format";
import { elapsed, traceTone } from "@/components/admin/admin-format";
import { StatusText } from "@/components/canvas/canvas-controls";
import { Button } from "@/components/ui/button";
import { AdminBlock, AdminBlockHead, AdminDetailHead, AdminFact, AdminFacts, AdminGrid, AdminNote, adminButton, adminFooterLink } from "@/components/admin/admin-blocks";
import { AdminMeta } from "@/components/admin/admin-meta";
import { TraceEventDetails } from "@/components/admin/trace-event-details";

export const metadata = { title: "Execução · Administração" };

const dateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "medium", timeZone: "America/Sao_Paulo" });

/** One chat turn event by event: what the model did, which tools ran with which inputs, and what came back. */
async function PlatformTracePage({ params }: PageProps<"/app/admin/traces/[id]">) {
  const context = await requirePlatformPage();
  if (!context) notFound();
  const detail = await agentTraceDetailSummary(context.db, (await params).id);
  if (!detail) notFound();
  const { trace, events } = detail;
  const title = `Execução de ${dateFormat.format(new Date(trace.startedAt))}`;
  return <>
    <AdminMeta title={title} />
    <AdminDetailHead back={{ href: "/app/admin/usage?secao=execucoes", label: "Voltar para execuções" }} title={title}
      sub={<><Link href={`/app/admin/clients/${trace.officeId}`} className={adminFooterLink}>{trace.officeName}</Link>, {trace.userEmail}</>}
      actions={trace.sentryTraceId && (
        <Button asChild variant="outline" className={adminButton}>
          <a href={sentryTraceUrl(trace.sentryTraceId)} target="_blank" rel="noreferrer">Abrir no Sentry<ArrowSquareOutIcon aria-hidden="true" /></a>
        </Button>
      )} />
    <AdminGrid>
      <AdminBlock label="Resumo da execução">
        <AdminFacts>
          <AdminFact label="Resultado"><StatusText tone={traceTone(trace.status)}>{traceStatusLabels[trace.status] ?? trace.status}</StatusText></AdminFact>
          <AdminFact label="Modelo" mono>{trace.provider}, {trace.modelId}</AdminFact>
          <AdminFact label="Duração">{elapsed(trace.startedAt, trace.finishedAt)}</AdminFact>
          <AdminFact label="Etapas">{trace.steps}</AdminFact>
          <AdminFact label="Ferramentas">{trace.toolCalls}</AdminFact>
          <AdminFact label="Tokens">{trace.inputTokens === null ? "Não registrado"
            : `${trace.inputTokens.toLocaleString("pt-BR")} de entrada, ${(trace.outputTokens ?? 0).toLocaleString("pt-BR")} de saída`}</AdminFact>
        </AdminFacts>
        {trace.error && <p role="status" className="flex items-start gap-2 text-[13.5px] text-destructive"><WarningCircleIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{trace.error}</p>}
      </AdminBlock>
      <AdminBlock labelledBy="trace-timeline">
        <AdminBlockHead id="trace-timeline" level={3} title="Linha do tempo" sub="Abra um evento para ver os dados que o modelo e as ferramentas trocaram." />
        <AdminNote>Estes registros guardam conteúdo de clientes. Abra só o necessário para investigar.</AdminNote>
        {events.length === 0 ? <p className="text-[13.5px] text-muted-foreground">Nenhum evento registrado.</p> : (
          <ol className="flex flex-col gap-0.5 border-t border-border pt-1">
            {events.map(event => (
              <li key={event.seq}>
                <TraceEventDetails traceId={trace.id} event={event} />
              </li>
            ))}
          </ol>
        )}
      </AdminBlock>
    </AdminGrid>
  </>;
}

export default officePage('/app/admin/traces/[id]', PlatformTracePage, AdminCanvas);
