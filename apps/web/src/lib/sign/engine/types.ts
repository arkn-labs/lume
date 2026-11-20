import type { NormalizedFieldRect } from "./pdf-coords";

// B1 inputs describe recorded evidence. B3 maps its own persistence records here.
export type EnvelopeRecord = {
  id: string;
  title: string;
  status: "draft" | "sent" | "completed" | "declined" | "voided" | "expired" | "in_progress" | "finalizing";
  sourcePdfFilename: string;
  sourcePdfHash: string;
  completedAt?: number | null;
  declinedAt?: number | null;
  voidedAt?: number | null;
};

export type SignerRecord = {
  id: string;
  name: string;
  email: string;
  signOrder: number;
  status: "pending" | "notified" | "signed" | "declined";
  signedAt?: number | null;
  declinedAt?: number | null;
};

export type AuditEventRecord = {
  id: string;
  event: string;
  actorType: string;
  /** Unix seconds, as in SignuDoc. */
  createdAt: number;
  actorEmail?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown> | null;
};

export type FieldRecord = NormalizedFieldRect & {
  id: string;
  signerId: string;
  /** One-based page number. */
  page: number;
  type: "signature" | "initials" | "date" | "text" | "number" | "dropdown" | "checkbox" | "radio" | "name" | "cpf_cnpj" | "oab";
  value?: string | null;
  checked?: boolean | null;
  submittedAt?: number | null;
  inputMethod?: "typed" | "drawn" | null;
  imageKey?: string | null;
};
