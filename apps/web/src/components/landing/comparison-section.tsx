import Link from "next/link";
import { CheckIcon } from "@/components/ui/icons";
import { quietLink } from "@/components/landing/public-frame";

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
 * styled on the landing's list-of-facts hairlines without marketing hype or unverified claims.
 */
export function LandingComparison({ showLinks = true }: { showLinks?: boolean }) {
  return (
    <section id="comparativo" aria-labelledby="comparativo-title" className="scroll-mt-24 px-5 py-24 sm:px-8 lg:py-32">
      <div className="mx-auto max-w-[1240px]">
        <div className="max-w-[62ch]">
          <h2 id="comparativo-title" className="text-[40px] leading-[1.05] tracking-[-0.03em] text-balance sm:text-[52px] lg:text-[64px]">
            Justisia e assinaturas genéricas de IA (ChatGPT, Claude)
          </h2>
          <p className="mt-5 text-[17px] leading-relaxed text-pretty text-muted-foreground lg:text-[18px]">
            Um chat genérico gera texto solto fora da sua rotina. Na Justisia, todo o escritório funciona integrado ao lado de uma agente jurídica capaz de atuar em todas as áreas do caso — da leitura dos autos e conferência na fonte até os prazos, o Word do escritório e a assinatura do cliente.
          </p>
        </div>

        <div className="mt-12 rounded-[12px] border border-border bg-card/65 px-5 sm:px-7 lg:mt-16">
          <div
            aria-hidden="true"
            className="hidden border-b border-line py-4 text-[13px] font-medium text-muted-foreground md:grid md:grid-cols-[minmax(0,3fr)_minmax(0,4.5fr)_minmax(0,4.5fr)] md:gap-10"
          >
            <span>Etapa</span>
            <span className="text-foreground">Na Justisia</span>
            <span>No ChatGPT, Claude ou IA genérica</span>
          </div>

          <dl>
            {COMPARISON_ROWS.map((row) => (
              <div
                key={row.topic}
                className="grid gap-4 border-b border-line py-6 md:grid-cols-[minmax(0,3fr)_minmax(0,4.5fr)_minmax(0,4.5fr)] md:gap-10"
              >
                <dt className="text-[18px] leading-snug tracking-[-0.015em] text-balance lg:text-[19px]">
                  {row.topic}
                </dt>
                <dd className="flex items-start gap-2.5 text-[15.5px] leading-relaxed text-pretty text-foreground">
                  <CheckIcon className="mt-1 size-4 shrink-0 text-success-ink" aria-hidden="true" />
                  <span>
                    <span className="mb-0.5 block text-[12.5px] font-medium text-muted-foreground md:hidden">
                      Na Justisia
                    </span>
                    {row.justisia}
                  </span>
                </dd>
                <dd className="pl-6.5 text-[15.5px] leading-relaxed text-pretty text-muted-foreground md:pl-0">
                  <span className="mb-0.5 block text-[12.5px] font-medium text-subtle-foreground md:hidden">
                    No ChatGPT, Claude ou IA genérica
                  </span>
                  {row.generic}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        {showLinks && (
          <div className="mt-8 flex flex-wrap items-center gap-2">
            <span className="mr-2 text-[14px] text-muted-foreground">Veja o comparativo detalhado:</span>
            <Link href="/justisia-vs-chatgpt" className={quietLink}>
              Justisia vs. ChatGPT →
            </Link>
            <Link href="/justisia-vs-claude" className={quietLink}>
              Justisia vs. Claude →
            </Link>
            <Link href="/conferencia-de-citacoes" className={quietLink}>
              Conferência de citações na fonte →
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}
