/*
 * How the office's Associados and Atividade read on screen, shared by the web and the app: the audit
 * categories and their labels, the words for an event's result, the sentences of the access history
 * and the shapes the two screens receive from `/api/collaboration` and `/api/office/audit`.
 */

export const auditCategories = ['acesso', 'conteudo', 'compartilhamento', 'exclusao', 'lume', 'integracoes', 'configuracoes'] as const;
export type AuditCategory = typeof auditCategories[number];

export const auditCategoryLabels: Record<AuditCategory, string> = {
  acesso: 'Acessos', conteudo: 'Documentos', compartilhamento: 'Compartilhamentos', exclusao: 'Exclusões',
  lume: 'Lume', integracoes: 'Integrações', configuracoes: 'Configurações',
};

export type OfficeAuditSource = 'judicial' | 'collaboration' | 'google' | 'ads' | 'knowledge';
export type AuditOutcome = 'ok' | 'denied' | 'error' | 'pending' | 'unknown';

export const auditOutcomeLabels: Record<AuditOutcome, string> = {
  ok: 'Concluído', denied: 'Negado', error: 'Falhou', pending: 'Em andamento', unknown: 'Sem confirmação',
};

// Shared with the case's own "Histórico de acessos", so both screens say the same thing.
export const collaborationActions: Record<string, (target: string | null) => string> = {
  'invitation.created': target => target ? `criou um convite para ${target}` : 'criou um convite',
  'invitation.accepted': () => 'aceitou o convite',
  'invitation.declined': () => 'recusou o convite',
  'invitation.revoked': target => target ? `cancelou o convite de ${target}` : 'cancelou um convite',
  'associate.removed': target => `removeu ${target ?? 'uma pessoa'} dos associados`,
  'participant.added': target => `incluiu ${target ?? 'uma pessoa'} no caso`,
  'participant.removed': target => `removeu ${target ?? 'uma pessoa'} do caso`,
};
export const collaborationLine = (action: string, target: string | null) => collaborationActions[action]?.(target) ?? `${action} ${target ?? ''}`.trim();

/** One event of Atividade, as `/api/office/audit` sends it: the address masked, never content. */
export type ActivityEntry = {
  id: string; source: 'audit' | OfficeAuditSource; action: string; category: AuditCategory; sensitive: boolean;
  actorKind: string; actor: string; actorUserId: string | null; line: string; outcome: string; occurredAt: string;
  resource: { kind: string; id: string | null; label: string | null; caseId: string | null; href: string | null } | null;
  /** Vault documents a Lume search used as sources: only id and name, never a passage. */
  sources: Array<{ id: string; name: string }>;
  ip: string | null; region: string | null; device: string | null; sessionId: string | null;
};
/** The 7-day figures above the list. */
export type ActivitySummary = { signIns: number; failures: number; devices: number; downloads: number; agentActions: number; sensitive: number };
/** A page of Atividade; the first one also carries the summary and the people of the filter. */
export type ActivityPage = { entries: ActivityEntry[]; next: string | null; summary?: ActivitySummary; people?: { id: string; name: string; kind: string }[] };

/** A person of Associados. */
export type CollaborationPerson = { id: string; name: string; email: string; avatarVersion?: string | null };
/** An invitation to be associates, sent or received. */
export type CollaborationInvitation = { id: string; email: string; status: string; expiresAt: string; inviterName: string };
/** What `/api/collaboration` sends to Associados (or, with a case, to its participants). */
export type CollaborationOverview = {
  associates: CollaborationPerson[]; participants: CollaborationPerson[]; owner: CollaborationPerson | null;
  incoming: CollaborationInvitation[]; outgoing: CollaborationInvitation[];
  history: { id: string; action: string; createdAt: string; actorName: string; targetName: string | null }[];
  isOwner: boolean; viewerId: string;
};
