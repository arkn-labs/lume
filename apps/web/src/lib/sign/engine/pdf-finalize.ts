import { PDFDocument, type PDFImage, type PDFPage, rgb } from "pdf-lib";

import { canonicalJson } from "./canonical-json";
import { formatAuditTimestamp, legalBr } from "./legal-br";
import { normalizedRectToPdfRect } from "./pdf-coords";
import { embedTextFaces, type TextFace } from "./pdf-fonts";
import { sha256Hex } from "./pdf-seal";
import { finishSignerSignedPdf, saveInstallSealedPdf, type SealConfiguration, type SealPurpose } from "./seal-identity";
import { verifyPdfSignatures } from "./verify-cms";
import type { AuditEventRecord, EnvelopeRecord, FieldRecord, SignerRecord } from "./types";

const DEFAULT_AUDIT_PAGE_SIZE = {
  height: 792,
  width: 612,
} as const;

export type SealedPdf = { body: Uint8Array; sha256: string };

export type FinalizedEnvelopeArtifacts = {
  certificate: SealedPdf;
  generatedAt: number;
  recipientCertificate: SealedPdf;
  signedPdf: SealedPdf;
};

export type PdfSealer = (pdfDocument: PDFDocument, purpose: SealPurpose) => Promise<Uint8Array>;

const CERTIFICATE_FINGERPRINT_VERSION = 1;

/**
 * A SHA-256 over every audit event the certificate is built from, in order,
 * unredacted. Printed on both certificates, so the record held by the sender
 * can later be shown to be the one the certificate was made from.
 */
export function computeAuditFingerprint(
  auditEvents: readonly AuditEventRecord[],
): string {
  return sha256Hex(
    new TextEncoder().encode(
      canonicalJson({
        events: [...auditEvents]
          .sort(compareAuditEvents)
          .map((event) => [
            event.id,
            event.createdAt,
            event.event,
            event.actorType,
            event.actorEmail ?? null,
            event.ipAddress ?? null,
            event.userAgent ?? null,
            event.metadata ?? null,
          ]),
        version: CERTIFICATE_FINGERPRINT_VERSION,
      }),
    ),
  );
}

export class PdfFinalizeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PdfFinalizeError";
  }
}

function redactAuditEventMetadataForRecipients(
  metadata: AuditEventRecord["metadata"],
): AuditEventRecord["metadata"] {
  if (!metadata) {
    return null;
  }

  const nextMetadata = { ...metadata };

  delete nextMetadata.signerEmail;
  // Who an email went to is another party's address.
  delete nextMetadata.recipient;
  // A correction's previous address is the same kind of third-party email.
  delete nextMetadata.previousEmail;

  return Object.keys(nextMetadata).length > 0 ? nextMetadata : null;
}

function redactAuditEventForRecipients(
  event: AuditEventRecord,
): AuditEventRecord {
  return {
    ...event,
    actorEmail: null,
    ipAddress: null,
    metadata: redactAuditEventMetadataForRecipients(event.metadata ?? null),
    userAgent: null,
  };
}

type WrappedLine = {
  font: TextFace;
  size: number;
  text: string;
};

function chunkLongWord(
  font: TextFace,
  size: number,
  maxWidth: number,
  word: string,
): string[] {
  if (font.widthOfTextAtSize(word, size) <= maxWidth) {
    return [word];
  }

  const chunks: string[] = [];
  let buffer = "";

  for (const character of word) {
    const candidate = `${buffer}${character}`;

    if (buffer && font.widthOfTextAtSize(candidate, size) > maxWidth) {
      chunks.push(buffer);
      buffer = character;
      continue;
    }

    buffer = candidate;
  }

  if (buffer) {
    chunks.push(buffer);
  }

  return chunks;
}

function wrapText(
  font: TextFace,
  size: number,
  maxWidth: number,
  text: string,
): WrappedLine[] {
  const normalized = text.trim();

  if (!normalized) {
    return [];
  }

  const rawWords = normalized
    .split(/\s+/)
    .flatMap((word) => chunkLongWord(font, size, maxWidth, word));
  const lines: string[] = [];
  let currentLine = "";

  for (const word of rawWords) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;

    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      currentLine = candidate;
      continue;
    }

    if (currentLine) {
      lines.push(currentLine);
    }

    currentLine = word;
  }

  if (currentLine) {
    lines.push(currentLine);
  }

  return lines.map((line) => ({
    font,
    size,
    text: line,
  }));
}

function fitTextSize(
  font: TextFace,
  text: string,
  maxWidth: number,
  maxHeight: number,
  preferredSize: number,
): number {
  let size = Math.min(preferredSize, maxHeight);

  while (size > 4 && font.widthOfTextAtSize(text, size) > maxWidth) {
    size -= 0.5;
  }

  return Math.max(4, size);
}

function getFieldPadding(widthPt: number, heightPt: number): number {
  return Math.max(2, Math.min(widthPt, heightPt) * 0.12);
}

export function shouldStampField(field: FieldRecord): boolean {
  if (field.type === "checkbox" || field.type === "radio") {
    return typeof field.checked === "boolean";
  }

  return typeof field.submittedAt === "number";
}

async function getEmbeddedPng(
  imageKey: string,
  imageCache: Map<string, PDFImage>,
  pdfDocument: PDFDocument,
  images: ReadonlyMap<string, Uint8Array>,
): Promise<PDFImage> {
  const cachedImage = imageCache.get(imageKey);

  if (cachedImage) {
    return cachedImage;
  }

  const bytes = images.get(imageKey);
  if (!bytes) throw new PdfFinalizeError("A imagem da assinatura não foi fornecida.");
  const embeddedImage = await pdfDocument.embedPng(bytes);

  imageCache.set(imageKey, embeddedImage);

  return embeddedImage;
}

function compareAuditEvents(left: AuditEventRecord, right: AuditEventRecord): number {
  return left.createdAt - right.createdAt || (left.id < right.id ? -1 : Number(left.id > right.id));
}

function getEnvelopeStatusLabel(status: EnvelopeRecord["status"]): string {
  switch (status) {
    case "completed":
      return "Concluído";
    case "declined":
      return "Recusado";
    case "voided":
      return "Cancelado";
    case "sent":
      return "Enviado";
    case "draft":
      return "Rascunho";
    case "expired":
      return "Expirado";
    default:
      return "Em andamento";
  }
}

function getCertificateTitle(envelope: EnvelopeRecord): string {
  return envelope.status === "completed"
    ? "Certificado de conclusão da Justisia"
    : "Certificado de auditoria da Justisia";
}

function getTerminalTimestampLabel(envelope: EnvelopeRecord): string {
  switch (envelope.status) {
    case "completed":
      return "Concluído em";
    case "declined":
      return "Recusado em";
    case "voided":
      return "Cancelado em";
    default:
      return "Registrado em";
  }
}

function resolveTerminalTimestamp(envelope: EnvelopeRecord): number | null {
  switch (envelope.status) {
    case "completed": return envelope.completedAt ?? null;
    case "declined": return envelope.declinedAt ?? null;
    case "voided": return envelope.voidedAt ?? null;
    default: return null;
  }
}

export async function stampFieldValue(
  field: FieldRecord,
  page: PDFPage,
  fonts: {
    auditRegular: TextFace;
    signature: TextFace;
  },
  imageCache: Map<string, PDFImage>,
  pdfDocument: PDFDocument,
  images: ReadonlyMap<string, Uint8Array>,
): Promise<void> {
  if (!shouldStampField(field)) {
    return;
  }

  const rect = normalizedRectToPdfRect(field, {
    heightPt: page.getHeight(),
    widthPt: page.getWidth(),
  });
  const padding = getFieldPadding(rect.widthPt, rect.heightPt);

  switch (field.type) {
    case "signature":
    case "initials": {
      if (field.inputMethod === "drawn" && field.imageKey) {
        const image = await getEmbeddedPng(
          field.imageKey,
          imageCache,
          pdfDocument,
          images,
        );
        const maxWidth = Math.max(4, rect.widthPt - padding * 2);
        const maxHeight = Math.max(4, rect.heightPt - padding * 2);
        const scaled = image.scaleToFit(maxWidth, maxHeight);
        const x = rect.xPt + (rect.widthPt - scaled.width) / 2;
        const y = rect.yPt + (rect.heightPt - scaled.height) / 2;

        page.drawImage(image, {
          height: scaled.height,
          width: scaled.width,
          x,
          y,
        });

        return;
      }

      const signatureValue = field.value?.trim();

      if (!signatureValue) {
        return;
      }

      const maxWidth = Math.max(12, rect.widthPt - padding * 2);
      const maxHeight = Math.max(10, rect.heightPt - padding * 2);
      const fontSize = fitTextSize(
        fonts.signature,
        signatureValue,
        maxWidth,
        maxHeight,
        Math.min(maxHeight, rect.heightPt * 0.9),
      );

      fonts.signature.drawText(page, signatureValue, {
        color: rgb(0.12, 0.12, 0.12),
        size: fontSize,
        x: rect.xPt + padding,
        y: rect.yPt + (rect.heightPt - fontSize) / 2 + fontSize * 0.1,
      });

      return;
    }
    case "date":
    case "text":
    case "number":
    case "dropdown":
    case "name":
    case "cpf_cnpj":
    case "oab": {
      const textValue = field.value?.trim();

      if (!textValue) {
        return;
      }

      const maxWidth = Math.max(12, rect.widthPt - padding * 2);
      const maxHeight = Math.max(10, rect.heightPt - padding * 2);
      const fontSize = fitTextSize(
        fonts.auditRegular,
        textValue,
        maxWidth,
        maxHeight,
        Math.min(maxHeight, rect.heightPt * 0.64),
      );

      fonts.auditRegular.drawText(page, textValue, {
        color: rgb(0.12, 0.12, 0.12),
        size: fontSize,
        x: rect.xPt + padding,
        y: rect.yPt + (rect.heightPt - fontSize) / 2 + fontSize * 0.2,
      });

      return;
    }
    case "checkbox": {
      const boxSize = Math.min(rect.widthPt, rect.heightPt, 14);
      const x = rect.xPt + padding / 2;
      const y = rect.yPt + (rect.heightPt - boxSize) / 2;

      page.drawRectangle({
        borderColor: rgb(0.18, 0.18, 0.18),
        borderWidth: 1.1,
        height: boxSize,
        width: boxSize,
        x,
        y,
      });

      if (field.checked) {
        page.drawLine({
          color: rgb(0.08, 0.08, 0.08),
          end: { x: x + boxSize * 0.42, y: y + boxSize * 0.2 },
          start: { x: x + boxSize * 0.16, y: y + boxSize * 0.5 },
          thickness: 1.4,
        });
        page.drawLine({
          color: rgb(0.08, 0.08, 0.08),
          end: { x: x + boxSize * 0.84, y: y + boxSize * 0.82 },
          start: { x: x + boxSize * 0.4, y: y + boxSize * 0.18 },
          thickness: 1.4,
        });
      }

      return;
    }
    case "radio": {
      // A ring for every button, and a dot in the one that was chosen.
      const diameter = Math.min(rect.widthPt, rect.heightPt, 14);
      const center = {
        x: rect.xPt + padding / 2 + diameter / 2,
        y: rect.yPt + rect.heightPt / 2,
      };

      page.drawCircle({
        borderColor: rgb(0.18, 0.18, 0.18),
        borderWidth: 1.1,
        size: diameter / 2,
        ...center,
      });

      if (field.checked) {
        page.drawCircle({
          color: rgb(0.08, 0.08, 0.08),
          size: diameter * 0.24,
          ...center,
        });
      }

      return;
    }
    default:
      return;
  }
}

/** Prints the recorded signer and time beside the signature when available. */
function stampSignatureManifestation(
  field: FieldRecord,
  page: PDFPage,
  font: TextFace,
  text: string,
): void {
  const pageWidth = page.getWidth();
  const rect = normalizedRectToPdfRect(field, {
    heightPt: page.getHeight(),
    widthPt: pageWidth,
  });
  const margin = 2;
  const fullWidth = pageWidth - margin * 2;
  const minimumSize = 5;
  // One line when it fits at a readable size, otherwise one line per part
  // (name, time, meaning), so nothing is shrunk away or runs off the page.
  const oneLineSize = fitTextSize(font, text, fullWidth, 7, 6.5);
  const lines =
    font.widthOfTextAtSize(text, oneLineSize) <= fullWidth &&
    oneLineSize >= minimumSize
      ? [text]
      : wrapText(font, minimumSize, fullWidth, text).map((line) => line.text);
  const size = Math.max(
    minimumSize,
    Math.min(
      ...lines.map((line) => fitTextSize(font, line, fullWidth, 7, 6.5)),
    ),
  );
  const lineHeight = size + 1.5;
  const blockHeight = lineHeight * lines.length;
  const below = rect.yPt - blockHeight;
  // The top line's baseline. Below the field when there is room, above it
  // at the foot of the page.
  const top =
    below >= margin
      ? rect.yPt - lineHeight
      : Math.min(
          rect.yPt + rect.heightPt + blockHeight - size,
          page.getHeight() - size - margin,
        );

  lines.forEach((line, index) => {
    const width = font.widthOfTextAtSize(line, size);
    // Starts under the field, moved left if it would run off the page.
    const x = Math.max(margin, Math.min(rect.xPt, pageWidth - width - margin));

    font.drawText(page, line, {
      color: rgb(0.2, 0.2, 0.24),
      size,
      x,
      y: top - index * lineHeight,
    });
  });
}

function buildAuditLines(input: {
  auditEvents: AuditEventRecord[];
  auditFingerprint?: string | null;
  copyRecipients?: readonly CertificateCopyRecipient[];
  envelope: EnvelopeRecord;
  fonts: {
    bold: TextFace;
    regular: TextFace;
  };
  maxWidth: number;
  redactForRecipients?: boolean;
  signedPdfSha256?: string | null;
  signers: SignerRecord[];
  verifyUrl?: string | null;
}) {
  const titleFontSize = 18;
  const sectionFontSize = 11;
  const bodyFontSize = 9.25;
  const lines: Array<WrappedLine & { gapAfter?: number; gapBefore?: number }> =
    [];

  const pushParagraph = (
    text: string,
    font: TextFace,
    size: number,
    options: { gapAfter?: number; gapBefore?: number } = {},
  ) => {
    const wrapped = wrapText(font, size, input.maxWidth, text);

    if (wrapped.length === 0) {
      return;
    }

    wrapped.forEach((line, index) => {
      lines.push({
        ...line,
        gapAfter: index === wrapped.length - 1 ? options.gapAfter : undefined,
        gapBefore: index === 0 ? options.gapBefore : undefined,
      });
    });
  };

  const terminalTimestamp = resolveTerminalTimestamp(input.envelope);
  const auditEvents = [...input.auditEvents].sort(compareAuditEvents);

  pushParagraph(
    getCertificateTitle(input.envelope),
    input.fonts.bold,
    titleFontSize,
    {
      gapAfter: 8,
    },
  );
  pushParagraph(
    `Identificador do envelope: ${input.envelope.id}`,
    input.fonts.regular,
    bodyFontSize,
  );
  pushParagraph(
    `Título do documento: ${input.envelope.title}`,
    input.fonts.regular,
    bodyFontSize,
  );
  pushParagraph(
    `PDF original: ${input.envelope.sourcePdfFilename}`,
    input.fonts.regular,
    bodyFontSize,
  );
  pushParagraph(
    `SHA-256 do documento original: ${input.envelope.sourcePdfHash}`,
    input.fonts.regular,
    bodyFontSize,
  );
  if (input.signedPdfSha256) {
    pushParagraph(
      `SHA-256 do documento assinado: ${input.signedPdfSha256}`,
      input.fonts.regular,
      bodyFontSize,
    );
  }

  if (input.auditFingerprint) {
    pushParagraph(
      `SHA-256 da trilha de auditoria: ${input.auditFingerprint}`,
      input.fonts.regular,
      bodyFontSize,
    );
  }

  pushParagraph(
    `Situação: ${getEnvelopeStatusLabel(input.envelope.status)}`,
    input.fonts.regular,
    bodyFontSize,
  );
  pushParagraph(
    `${getTerminalTimestampLabel(input.envelope)}: ${formatAuditTimestamp(terminalTimestamp)}`,
    input.fonts.regular,
    bodyFontSize,
    {
      gapAfter: 10,
    },
  );

  pushParagraph(`${legalBr.evidence} Versão do texto: ${legalBr.version}.`, input.fonts.regular, bodyFontSize, { gapAfter: 10 });

  pushParagraph("Signatários", input.fonts.bold, sectionFontSize, {
    gapAfter: 4,
  });

  for (const signer of input.signers) {
    const actionLabel = getSignerCertificateActionLabel(input.envelope, signer);
    const signerLabel = input.redactForRecipients
      ? `${signer.signOrder}. ${signer.name} | ${actionLabel}`
      : `${signer.signOrder}. ${signer.name} <${signer.email}> | ${actionLabel}`;

    pushParagraph(signerLabel, input.fonts.regular, bodyFontSize);

    for (const detail of describeSignerEvidence(
      signer,
      input.auditEvents,
      Boolean(input.redactForRecipients),
    )) {
      pushParagraph(`   ${detail}`, input.fonts.regular, bodyFontSize);
    }
  }

  if (input.copyRecipients && input.copyRecipients.length > 0) {
    pushParagraph("Destinatários em cópia", input.fonts.bold, sectionFontSize, {
      gapAfter: 4,
      gapBefore: 10,
    });
    pushParagraph(
      "Destinatários indicados para receber uma cópia do documento finalizado.",
      input.fonts.regular,
      bodyFontSize,
    );

    for (const recipient of input.copyRecipients) {
      pushParagraph(
        input.redactForRecipients
          ? recipient.name
          : `${recipient.name} <${recipient.email}>`,
        input.fonts.regular,
        bodyFontSize,
      );
    }
  }

  pushParagraph("Eventos de auditoria", input.fonts.bold, sectionFontSize, {
    gapAfter: 4,
    gapBefore: 10,
  });

  for (const event of auditEvents) {
    const actor =
      event.actorEmail ??
      (typeof event.metadata?.signerEmail === "string"
        ? event.metadata.signerEmail
        : Object.hasOwn(ACTOR_LABELS, event.actorType) ? ACTOR_LABELS[event.actorType] : "Outro participante");
    const signerName =
      typeof event.metadata?.signerName === "string"
        ? event.metadata.signerName
        : null;
    const actorLabel =
      signerName && actor !== signerName ? `${signerName} <${actor}>` : actor;

    const eventLabel = Object.hasOwn(AUDIT_EVENT_LABELS, event.event)
      ? AUDIT_EVENT_LABELS[event.event]
      : "Outro evento registrado";

    pushParagraph(
      `${formatAuditTimestamp(event.createdAt)} | ${eventLabel} | ${actorLabel}`,
      input.fonts.regular,
      bodyFontSize,
    );

    for (const detail of describeEventEvidence(event)) {
      pushParagraph(`   ${detail}`, input.fonts.regular, bodyFontSize);
    }
  }

  pushParagraph("Como conferir este registro", input.fonts.bold, sectionFontSize, {
    gapAfter: 4,
    gapBefore: 10,
  });
  const verifyPrefix = input.verifyUrl
    ? `Envie o PDF assinado ou cole o SHA-256 em ${input.verifyUrl} para conferir a integridade e o registro na Justisia. `
    : "";
  pushParagraph(
    `${verifyPrefix}Compare os valores SHA-256 deste registro com os arquivos recebidos. Um leitor de PDF pode verificar a integridade dos bytes cobertos pela assinatura e informar se confia no certificado.`,
    input.fonts.regular,
    bodyFontSize,
  );

  return lines;
}

const ACTOR_LABELS: Record<string, string> = {
  sender: "Remetente",
  signer: "Signatário",
  system: "Sistema",
};

const AUDIT_EVENT_LABELS: Record<string, string> = {
  created: "Envelope criado",
  sent: "Envelope enviado",
  viewed: "Documento visualizado",
  consented: "Consentimento registrado",
  verified: "Verificação concluída",
  verification_failed: "Falha na verificação",
  signed: "Assinatura registrada",
  declined: "Assinatura recusada",
  reminded_manual: "Lembrete manual",
  email_sent: "E-mail enviado",
  completed: "Envelope concluído",
  voided: "Envelope cancelado",
  deadline_changed: "Prazo alterado",
  expired: "Envelope expirado",
  reminded_auto: "Lembrete automático",
  copied: "Cópia registrada",
  signer_corrected: "Dados do signatário corrigidos",
};

const AUTHENTICATION_LABELS: Record<string, string> = {
  access_code: "código de acesso do remetente",
  account: "conta própria",
  email_code: "código de uso único enviado por e-mail",
  signing_link: "link de assinatura",
  icp_brasil_csc: "certificado digital via CSC",
};

const SIGNATURE_METHOD_LABELS: Record<string, string> = {
  typed: "nome digitado",
  drawn: "assinatura desenhada",
  certificate: "certificado digital",
};

function methodLabel(labels: Record<string, string>, method: string): string {
  return Object.hasOwn(labels, method) ? labels[method] : "outro método registrado";
}

function readStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

/**
 * A signature the signer made with their own certificate via the
 * install's signing provider: its level, the provider, and the certificate.
 */
function describeProviderSignatureEvidence(
  signed: AuditEventRecord | undefined,
  redacted: boolean,
): string[] {
  const value = signed?.metadata?.providerSignature;

  if (!value || typeof value !== "object") {
    return [];
  }

  const signature = value as Record<string, unknown>;
  const level =
    signature.level === "qualified"
      ? "assinatura eletrônica qualificada"
      : signature.level === "advanced"
        ? "assinatura eletrônica avançada"
        : null;

  if (!level) {
    return [];
  }

  const provider =
    typeof signature.provider === "string"
      ? ` via ${signature.provider}`
      : "";
  const details = [
    `Tipo registrado: ${level}${provider}. A assinatura consta no PDF assinado.`,
  ];

  if (!redacted && typeof signature.certificateSubject === "string") {
    const issuer =
      typeof signature.certificateIssuer === "string"
        ? `, emitido por ${signature.certificateIssuer}`
        : "";
    const serial =
      typeof signature.certificateSerialNumber === "string"
        ? `, número de série ${signature.certificateSerialNumber}`
        : "";
    const validTo =
      typeof signature.certificateValidTo === "number"
        ? `, válido até ${formatAuditTimestamp(signature.certificateValidTo)}`
        : "";

    details.push(
      `Certificado de assinatura: ${signature.certificateSubject}${issuer}${serial}${validTo}`,
    );
    if (typeof signature.cpf === "string" && /^\d{11}$/.test(signature.cpf)) {
      details.push(`CPF no certificado: ${signature.cpf}`);
    }
    if (typeof signature.cnpj === "string" && /^\d{14}$/.test(signature.cnpj)) {
      details.push(`CNPJ no certificado: ${signature.cnpj}`);
    }
  }

  if (signature.timestamped === true) {
    details.push(
      "A assinatura contém um carimbo do tempo.",
    );
  }

  return details;
}

function isRevertedSignerCorrection(event: AuditEventRecord): boolean {
  return (
    event.event === "signer_corrected" && event.metadata?.reverted === true
  );
}

/**
 * Index at which this signer's current identity begins. A correction that
 * was later reversed restores the previous identity, so earlier consent
 * still counts.
 */
function currentSignerIdentityStart(
  events: readonly AuditEventRecord[],
): number {
  const starts = [0];

  for (let index = 0; index < events.length; index += 1) {
    const event = events[index];

    if (event?.event !== "signer_corrected") {
      continue;
    }

    if (isRevertedSignerCorrection(event)) {
      if (starts.length > 1) {
        starts.pop();
      }
    } else {
      starts.push(index + 1);
    }
  }

  return starts[starts.length - 1] ?? 0;
}

/** What the record shows about how one signer was identified and agreed. */
function describeSignerEvidence(
  signer: SignerRecord,
  auditEvents: readonly AuditEventRecord[],
  redacted: boolean,
): string[] {
  const forSigner = auditEvents.filter(
    (event) => event.metadata?.signerId === signer.id,
  ).sort(compareAuditEvents);
  const details: string[] = [];
  const signed = forSigner.find((event) => event.event === "signed");
  // A correction clears the row's consent. The first consented event for
  // this signer id can still be the previous person's, so only agreement
  // recorded after the latest standing correction counts as this
  // recipient's. A reversal restores the earlier identity, including that
  // earlier agreement.
  const identityStart = currentSignerIdentityStart(forSigner);
  let consented: AuditEventRecord | undefined;

  for (let index = forSigner.length - 1; index >= identityStart; index -= 1) {
    const event = forSigner[index];

    if (event?.event === "consented") {
      consented = event;
      break;
    }
  }

  const checks = readStringArray(signed?.metadata?.authMethods).map(
    (method) => methodLabel(AUTHENTICATION_LABELS, method),
  );
  if (checks.length > 0) {
    details.push(`Métodos de verificação registrados: ${checks.join(", ")}`);
  }

  if (consented) {
    details.push(
      `Consentimento para uso de registros e assinaturas eletrônicas registrado em ${formatAuditTimestamp(consented.createdAt)}${
        typeof consented.metadata?.disclosureVersion === "string"
          ? ` (versão ${consented.metadata.disclosureVersion})`
          : ""
      }`,
    );
  }

  const methods = readStringArray(signed?.metadata?.signatureMethods).map(
    (method) => methodLabel(SIGNATURE_METHOD_LABELS, method),
  );

  if (methods.length > 0) {
    details.push(`Método de assinatura registrado: ${methods.join(", ")}`);
  }

  details.push(...describeProviderSignatureEvidence(signed, redacted));

  if (!redacted && signed?.ipAddress) {
    details.push(`Endereço IP registrado na assinatura: ${signed.ipAddress}`);
  }

  return details;
}

function describeEventEvidence(event: AuditEventRecord): string[] {
  const details: string[] = [];
  const metadata = event.metadata ?? {};

  if (event.ipAddress || event.userAgent) {
    details.push(
      [
        event.ipAddress ? `IP ${event.ipAddress}` : null,
        event.userAgent ? `navegador ${event.userAgent.slice(0, 160)}` : null,
      ]
        .filter(Boolean)
        .join(" | "),
    );
  }

  if (typeof metadata.timezoneOffsetMinutes === "number") {
    const offset = -metadata.timezoneOffsetMinutes;
    const sign = offset >= 0 ? "+" : "-";
    const hours = Math.floor(Math.abs(offset) / 60);
    const minutes = Math.abs(offset) % 60;

    details.push(
      `Fuso informado pelo navegador: UTC${sign}${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`,
    );
  }

  if (event.event === "email_sent") {
    const recipient =
      typeof metadata.recipient === "string" ? metadata.recipient : null;
    const messageId =
      typeof metadata.messageId === "string" ? metadata.messageId : null;

    details.push(
      [
        "e-mail",
        recipient ? `para ${recipient}` : null,
        messageId ? `aceito pelo provedor de e-mail com o identificador ${messageId}` : null,
      ]
        .filter(Boolean)
        .join(" "),
    );
  }

  if (event.event === "signer_corrected") {
    details.push(metadata.reverted === true ? "Correção revertida" : "Correção registrada");
    const previous = [metadata.previousName, metadata.previousEmail]
      .filter((value): value is string => typeof value === "string" && value.length > 0);
    const current = [metadata.signerName, metadata.signerEmail]
      .filter((value): value is string => typeof value === "string" && value.length > 0);
    if (previous.length && current.length && previous.join(" ") !== current.join(" ")) {
      details.push(`Dados anteriores: ${previous.join(" | ")}. Dados atualizados: ${current.join(" | ")}.`);
    }
  }

  if (event.event === "verified" && typeof metadata.method === "string") {
    details.push(
      `Verificação concluída: ${methodLabel(AUTHENTICATION_LABELS, metadata.method)}`,
    );
  }

  if (
    event.event === "verification_failed" &&
    typeof metadata.method === "string"
  ) {
    details.push(
      `Verificação falhou: ${methodLabel(AUTHENTICATION_LABELS, metadata.method)}`,
    );
  }

  return details;
}

function getSignerCertificateActionLabel(
  envelope: EnvelopeRecord,
  signer: SignerRecord,
): string {
  switch (signer.status) {
    case "signed":
      return `Assinou em ${formatAuditTimestamp(signer.signedAt)}`;
    case "declined":
      return `Recusou em ${formatAuditTimestamp(signer.declinedAt)}`;
    case "notified":
      if (envelope.status === "voided") {
        return "Aguardava assinatura quando o envelope foi cancelado";
      }

      if (envelope.status === "declined") {
        return "Aguardava assinatura quando o envelope foi recusado";
      }

      return "Aguardando assinatura";
    case "pending":
      return "Etapa de assinatura pendente";
    default: {
      const exhaustiveStatus: never = signer.status;
      return exhaustiveStatus;
    }
  }
}

function appendAuditTrailPages(input: {
  auditEvents: AuditEventRecord[];
  auditFingerprint?: string | null;
  copyRecipients?: readonly CertificateCopyRecipient[];
  envelope: EnvelopeRecord;
  fonts: {
    bold: TextFace;
    regular: TextFace;
  };
  pdfDocument: PDFDocument;
  redactForRecipients?: boolean;
  signedPdfSha256?: string | null;
  signers: SignerRecord[];
  verifyUrl?: string | null;
}) {
  const templatePage = input.pdfDocument.getPageCount()
    ? input.pdfDocument.getPage(0)
    : null;
  const pageSize = templatePage
    ? {
        height: Math.max(300, templatePage.getHeight()),
        width: Math.max(300, templatePage.getWidth()),
      }
    : DEFAULT_AUDIT_PAGE_SIZE;
  const margin = 48;
  const maxWidth = pageSize.width - margin * 2;
  const lineHeightMultiplier = 1.24;
  const lines = buildAuditLines({
    auditEvents: input.auditEvents,
    auditFingerprint: input.auditFingerprint,
    copyRecipients: input.copyRecipients,
    envelope: input.envelope,
    fonts: input.fonts,
    maxWidth,
    redactForRecipients: input.redactForRecipients,
    signedPdfSha256: input.signedPdfSha256,
    signers: input.signers,
    verifyUrl: input.verifyUrl,
  });

  let page = input.pdfDocument.addPage([pageSize.width, pageSize.height]);
  let cursorY = pageSize.height - margin;

  for (const line of lines) {
    cursorY -= line.gapBefore ?? 0;

    const lineHeight = line.size * lineHeightMultiplier;

    if (cursorY - lineHeight < margin) {
      page = input.pdfDocument.addPage([pageSize.width, pageSize.height]);
      cursorY = pageSize.height - margin;
    }

    line.font.drawText(page, line.text, {
      color: rgb(0.14, 0.14, 0.14),
      size: line.size,
      x: margin,
      y: cursorY - line.size,
    });

    cursorY -= lineHeight;
    cursorY -= line.gapAfter ?? 0;
  }
}

/** Someone sent a copy of the finished document who did not sign it. */
export type CertificateCopyRecipient = { email: string; name: string };

export type CertificateInput = {
  auditEvents: AuditEventRecord[];
  copyRecipients?: readonly CertificateCopyRecipient[];
  envelope: EnvelopeRecord;
  redactForRecipients?: boolean;
  signedPdfSha256?: string | null;
  signers: SignerRecord[];
  verifyUrl?: string | null;
};

type SealOption = { seal: PdfSealer };

export async function renderEnvelopeCertificatePdf(
  input: CertificateInput,
  { seal }: SealOption,
): Promise<Uint8Array> {
  if (!["completed", "declined", "voided"].includes(input.envelope.status)) {
    throw new PdfFinalizeError("O certificado exige um envelope concluído, recusado ou cancelado.");
  }

  const pdfDocument = await PDFDocument.create();
  const faces = await embedTextFaces(
    pdfDocument,
    [
      input.envelope,
      input.signers,
      input.auditEvents,
      input.copyRecipients ?? [],
      input.verifyUrl ?? "",
    ],
    { bold: true, certificate: true },
  );

  appendAuditTrailPages({
    auditEvents: input.redactForRecipients
      ? input.auditEvents.map(redactAuditEventForRecipients)
      : input.auditEvents,
    auditFingerprint: computeAuditFingerprint(input.auditEvents),
    copyRecipients: input.copyRecipients,
    envelope: input.envelope,
    fonts: faces,
    pdfDocument,
    redactForRecipients: input.redactForRecipients,
    signedPdfSha256: input.signedPdfSha256,
    signers: input.signers,
    verifyUrl: input.verifyUrl,
  });
  pdfDocument.setTitle(`${getCertificateTitle(input.envelope)}: ${input.envelope.title}`);
  pdfDocument.setProducer("Justisia");
  pdfDocument.setCreator("Justisia");
  pdfDocument.setLanguage("pt-BR");

  return seal(pdfDocument, "certificate");
}

export class SourceDocumentChangedError extends PdfFinalizeError {
  constructor() {
    super(
      "O PDF original difere do documento enviado para assinatura.",
    );
    this.name = "SourceDocumentChangedError";
  }
}

export type RenderFinalizedInput = CertificateInput & {
  fields: FieldRecord[];
  images?: ReadonlyMap<string, Uint8Array>;
  includeAuditTrail?: boolean;
  sourcePdf: Uint8Array;
};

export async function renderFinalizedEnvelopePdf(
  input: RenderFinalizedInput,
  { seal }: SealOption,
): Promise<Uint8Array> {
  if (sha256Hex(input.sourcePdf) !== input.envelope.sourcePdfHash) {
    throw new SourceDocumentChangedError();
  }

  const pdfDocument = await PDFDocument.load(input.sourcePdf, { updateMetadata: false });
  const images = input.images ?? new Map<string, Uint8Array>();

  const stampedFields = input.fields
    .filter(shouldStampField)
    .sort((left, right) => left.page - right.page || left.y - right.y);
  const manifestations = new Map<string, string>();
  for (const signer of input.signers) {
    if (signer.status === "signed" && signer.signedAt != null) {
      manifestations.set(signer.id, `${signer.name} | ${formatAuditTimestamp(signer.signedAt)}`);
    }
  }
  // The signed document embeds glyphs for the stamped values only. The
  // certificate's wording is added when the audit trail is appended to it.
  const faces = await embedTextFaces(
    pdfDocument,
    [
      stampedFields.map((field) => field.value),
      [...manifestations.values()],
      input.includeAuditTrail
        ? [
            input.envelope,
            input.signers,
            input.auditEvents,
            input.copyRecipients ?? [],
            input.verifyUrl ?? "",
          ]
        : [],
    ],
    {
      bold: Boolean(input.includeAuditTrail),
      certificate: Boolean(input.includeAuditTrail),
      signature: stampedFields.some(
        (field) =>
          (field.type === "signature" || field.type === "initials") &&
          field.inputMethod !== "drawn",
      ),
    },
  );
  const imageCache = new Map<string, PDFImage>();

  for (const field of stampedFields) {
    const page = pdfDocument.getPages()[field.page - 1];

    if (!page) {
      throw new PdfFinalizeError(
        `O campo ${field.id} aponta para a página ${field.page}, que não existe.`,
      );
    }

    await stampFieldValue(
      field,
      page,
      { auditRegular: faces.regular, signature: faces.signature },
      imageCache,
      pdfDocument,
      images,
    );

    const manifestation =
      field.type === "signature" ? manifestations.get(field.signerId) : null;

    if (manifestation) {
      stampSignatureManifestation(field, page, faces.regular, manifestation);
    }
  }

  try {
    pdfDocument.getForm().flatten();
  } catch {
    // Many source PDFs have no AcroForm. Stamping still produces the final locked view.
  }

  if (input.includeAuditTrail) {
    appendAuditTrailPages({
      auditEvents: input.auditEvents,
      copyRecipients: input.copyRecipients,
      envelope: input.envelope,
      fonts: faces,
      pdfDocument,
      signers: input.signers,
      verifyUrl: input.verifyUrl,
    });
  }

  return seal(pdfDocument, "signed-document");
}

export type FinalizeEnvelopeInput = Omit<RenderFinalizedInput,
  "redactForRecipients" | "signedPdfSha256"> & {
  /** The last signer revision, already tied to this envelope by the caller. */
  signedRevision?: Uint8Array;
};

export async function finalizeEnvelope(
  input: FinalizeEnvelopeInput,
  config: SealConfiguration,
): Promise<FinalizedEnvelopeArtifacts> {
  return finalizeEnvelopeWithArtifacts(input, config, async (_name, generate) => {
    const body = await generate();
    return { body, sha256: sha256Hex(body) };
  });
}

/** Use the hash of the published PDF when resuming certificate generation after a retry. */
export async function finalizeEnvelopeWithArtifacts<Artifact extends { sha256: string }>(
  input: FinalizeEnvelopeInput,
  config: SealConfiguration,
  publish: (name: "signedPdf" | "certificate" | "recipientCertificate", generate: () => Promise<Uint8Array>) => Promise<Artifact>,
) {
  if (input.envelope.status === "declined" || input.envelope.status === "voided" || input.envelope.status === "expired") {
    throw new PdfFinalizeError("A situação do envelope impede a finalização.");
  }
  if (sha256Hex(input.sourcePdf) !== input.envelope.sourcePdfHash) {
    throw new SourceDocumentChangedError();
  }

  const signingTime = config.signingTime ?? new Date();
  const generatedAt = Math.floor(signingTime.getTime() / 1000);
  const envelope: EnvelopeRecord = {
    ...input.envelope,
    completedAt: input.envelope.completedAt ?? generatedAt,
    status: "completed",
  };
  const seal: PdfSealer = (document, purpose) =>
    saveInstallSealedPdf(document, purpose, { ...config, signingTime });

  const signedPdf = await publish("signedPdf", async () => {
    if (!input.signedRevision) return renderFinalizedEnvelopePdf({ ...input, envelope }, { seal });
    const verification = await verifyPdfSignatures(input.signedRevision);
    if (!verification.intact) {
      throw new PdfFinalizeError("A revisão final do signatário não tem cobertura criptográfica válida.");
    }
    return (await finishSignerSignedPdf(input.signedRevision, config)).bytes;
  });
  const certificateInput: CertificateInput = {
    auditEvents: input.auditEvents,
    copyRecipients: input.copyRecipients,
    envelope,
    signedPdfSha256: signedPdf.sha256,
    signers: input.signers,
    verifyUrl: input.verifyUrl,
  };
  const certificate = await publish("certificate", () => renderEnvelopeCertificatePdf(certificateInput, { seal }));
  const recipientCertificate = await publish("recipientCertificate", () =>
    renderEnvelopeCertificatePdf({ ...certificateInput, redactForRecipients: true }, { seal }));
  return {
    certificate,
    generatedAt,
    recipientCertificate,
    signedPdf,
  };
}
