import { CheckIcon } from "@/components/ui/icons";

const COMPARISON_ROWS = [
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
 * Sober process comparison between Justisia and a generic AI chat, styled on the landing's
 * list-of-facts hairlines without marketing hype or unverified claims.
 */
export function LandingComparison() {
  return (
    <section id="comparativo" aria-labelledby="comparativo-title" className="scroll-mt-24 px-5 py-24 sm:px-8 lg:py-32">
      <div className="mx-auto max-w-[1240px]">
        <div className="max-w-[60ch]">
          <h2 id="comparativo-title" className="text-[40px] leading-[1.05] tracking-[-0.03em] text-balance sm:text-[52px] lg:text-[64px]">
            Justisia e IA genérica no dia a dia do caso
          </h2>
          <p className="mt-5 text-[17px] leading-relaxed text-pretty text-muted-foreground lg:text-[18px]">
            A diferença não está em gerar texto mais rápido, e sim em conferir a fonte, respeitar o padrão do escritório e fechar o fluxo até a assinatura.
          </p>
        </div>

        <div className="mt-12 border-t border-line lg:mt-16">
          <div
            aria-hidden="true"
            className="hidden border-b border-line py-4 text-[13.5px] font-medium text-muted-foreground md:grid md:grid-cols-[minmax(0,3fr)_minmax(0,4.5fr)_minmax(0,4.5fr)] md:gap-10"
          >
            <span>Etapa</span>
            <span className="text-foreground">Na Justisia</span>
            <span>Em uma IA genérica</span>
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
                <dd className="text-[15.5px] leading-relaxed text-pretty text-muted-foreground md:pl-0 pl-6.5">
                  <span className="mb-0.5 block text-[12.5px] font-medium text-subtle-foreground md:hidden">
                    Em uma IA genérica
                  </span>
                  {row.generic}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
