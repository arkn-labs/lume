import Link from "next/link";
import { CheckIcon } from "@/components/ui/icons";

export const COMPARISON_ROWS = [
  {
    topic: "Escritório integrado em todas as áreas",
    justisia: "Uma única agente atua em casos, Cofre, agenda de prazos, tarefas, clientes, playbooks, honorários, DJEN e portal do cliente — sem copiar e colar entre 5 ferramentas.",
    generic: "Fica presa numa janela de chat isolada; você continua precisando de planilhas, drive externo, agenda e outro sistema para processos e clientes.",
  },
  {
    topic: "Conferência de citações",
    justisia: "Compara cada norma e julgado com a fonte original e marca no texto o que confere, sustenta em parte, não tem fonte ou contradiz.",
    generic: "Redige citações em texto corrido; cabe ao advogado abrir outra aba e conferir uma por uma na mão.",
  },
  {
    topic: "Modelo do escritório",
    justisia: "Exporta a minuta em DOCX ou PDF com a fonte, as margens e o espaçamento do modelo Word do escritório.",
    generic: "Entrega texto sem formatação para copiar, colar e ajustar manualmente a cada peça.",
  },
  {
    topic: "Contexto dos autos",
    justisia: "Lê os arquivos do caso no Cofre, inclusive PDFs digitalizados, e lembra as regras do escritório sem repetir contexto.",
    generic: "Cada conversa começa sem histórico do caso e exige reenviar anexos e instruções.",
  },
  {
    topic: "Controle e permissões",
    justisia: "Mostra o que vai alterar ou enviar e aguarda sua confirmação conforme o modo de permissão escolhido.",
    generic: "Fica isolada do fluxo de casos, prazos e envios, sem trilha de auditoria do escritório.",
  },
  {
    topic: "Assinatura pelo celular",
    justisia: "Envia o PDF pelo portal do cliente para assinatura no celular e arquiva a cópia selada com certificado no Cofre.",
    generic: "Exige outra ferramenta para enviar contratos, acompanhar assinaturas e guardar os arquivos.",
  },
  {
    topic: "Isolamento por escritório",
    justisia: "Cada escritório acessa apenas os próprios casos, pastas restritas e histórico de atividade.",
    generic: "Conversas soltas sem separação por caso, controle de participantes ou registro de auditoria.",
  },
] as const;

/**
 * Sober process comparison between Justisia and generic AI subscriptions (ChatGPT, Claude),
 * styled in the landing's daylight atelier hairline grid.
 */
export function LandingComparison({ showLinks = true }: { showLinks?: boolean }) {
  return (
    <section id="comparativo" aria-labelledby="comparativo-title" className="scroll-mt-24 px-[var(--jx-gutter)] py-20 lg:py-28">
      <div className="max-w-[66ch]">
        <p className="jx-label text-muted-foreground">Quadro comparativo</p>
        <h2 id="comparativo-title" className="jx-display mt-4 text-[clamp(32px,4.4vw,72px)] text-[var(--jx-paper-ink)]">
          Justisia e assinaturas genéricas de IA (ChatGPT, Claude)
        </h2>
        <p className="mt-6 text-[16.5px] leading-relaxed text-pretty text-muted-foreground lg:text-[17.5px]">
          Um chat genérico gera texto solto fora da sua rotina. Na Justisia, todo o escritório funciona integrado ao lado de uma agente jurídica capaz de atuar em todas as áreas do caso — da leitura dos autos e conferência na fonte até os prazos, o Word do escritório e a assinatura do cliente.
        </p>
      </div>

      <div className="mt-14 lg:mt-16">
        <div
          aria-hidden="true"
          className="hidden border-b border-[var(--jx-paper-line-strong)] pb-4 md:grid md:grid-cols-6 md:gap-x-[var(--jx-gutter)]"
        >
          <span className="jx-label col-span-2 text-subtle-foreground">Etapa</span>
          <span className="jx-label col-span-2 text-[var(--jx-sky-deep)]">Na Justisia</span>
          <span className="jx-label col-span-2 text-subtle-foreground">No ChatGPT, Claude ou IA genérica</span>
        </div>

        <dl>
          {COMPARISON_ROWS.map((row) => (
            <div
              key={row.topic}
              className="grid gap-4 border-b border-line py-7 md:grid-cols-6 md:gap-x-[var(--jx-gutter)]"
            >
              <dt className="text-[clamp(19px,1.7vw,24px)] leading-[1.16] font-medium tracking-[-0.025em] text-balance text-foreground md:col-span-2">
                {row.topic}
              </dt>
              <dd className="flex items-start gap-2.5 text-[15.5px] leading-relaxed text-pretty text-foreground md:col-span-2">
                <CheckIcon className="mt-1 size-4 shrink-0 text-[var(--jx-sky-deep)]" aria-hidden="true" />
                <span>
                  <span className="jx-label mb-1.5 block text-[var(--jx-sky-deep)] md:hidden">
                    Na Justisia
                  </span>
                  {row.justisia}
                </span>
              </dd>
              <dd className="pl-6.5 text-[15.5px] leading-relaxed text-pretty text-muted-foreground md:col-span-2 md:pl-0">
                <span className="jx-label mb-1.5 block text-subtle-foreground md:hidden">
                  No ChatGPT, Claude ou IA genérica
                </span>
                {row.generic}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      {showLinks && (
        <div className="mt-10 flex flex-wrap items-center gap-2">
          <span className="mr-2 text-[14px] text-muted-foreground">Veja o comparativo detalhado:</span>
          <Link prefetch={false} href="/justisia-vs-chatgpt" className="jx-chip text-[13px] font-medium">
            Justisia vs. ChatGPT →
          </Link>
          <Link prefetch={false} href="/justisia-vs-claude" className="jx-chip text-[13px] font-medium">
            Justisia vs. Claude →
          </Link>
          <Link prefetch={false} href="/conferencia-de-citacoes" className="jx-chip text-[13px] font-medium">
            Conferência de citações na fonte →
          </Link>
        </div>
      )}
    </section>
  );
}
