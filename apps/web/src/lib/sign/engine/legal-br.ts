export const legalBr = {
  version: "br-2026-v1",
  consent: "Concordo em usar registros e assinaturas eletrônicas neste envelope.",
  evidence:
    "Este certificado reúne os dados e eventos registrados pela Justisia neste envelope. " +
    "A MP nº 2.200-2/2001 (art. 10) trata de documentos eletrônicos e da comprovação de autoria e integridade. " +
    "A Lei nº 14.063/2020 (art. 4º) descreve as modalidades de assinatura eletrônica.",
} as const;

const dateOptions = { dateStyle: "short", timeStyle: "medium" } as const;
const utc = new Intl.DateTimeFormat("pt-BR", { ...dateOptions, timeZone: "UTC" });
const brasilia = new Intl.DateTimeFormat("pt-BR", {
  ...dateOptions,
  timeZone: "America/Sao_Paulo",
});

export function formatAuditTimestamp(timestamp: number | null | undefined): string {
  if (timestamp == null) return "Sem horário registrado";
  const instant = new Date(timestamp * 1000);
  return `${utc.format(instant)} UTC / ${brasilia.format(instant)} (Brasília)`;
}
