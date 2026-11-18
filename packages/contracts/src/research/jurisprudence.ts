import { z } from 'zod';

export const researchMaterialKinds = ['ementa', 'full_text'] as const;
export type ResearchMaterialKind = (typeof researchMaterialKinds)[number];
export const researchMaterialStatuses = ['pending', 'fetching', 'processing', 'ready', 'unavailable', 'failed', 'restricted'] as const;
export type ResearchMaterialStatus = (typeof researchMaterialStatuses)[number];
export const researchSourceStatuses = ['candidate', 'active', 'unavailable', 'restricted'] as const;
export type ResearchSourceStatus = (typeof researchSourceStatuses)[number];
export const researchJobStatuses = ['queued', 'running', 'completed', 'failed', 'cancelled'] as const;
export type ResearchJobStatus = (typeof researchJobStatuses)[number];

export const searchFiltersSchema = z.object({
  court: z.string().trim().max(40).optional(),
  courts: z.array(z.string().trim().min(1).max(40)).min(1).max(30).optional(),
  decisionTypes: z.array(z.enum(['acordao','decisao','sentenca','sumula','outros','unknown'])).min(1).max(6).optional(),
  installations: z.array(z.string().min(1).max(128)).min(1).max(30).optional(),
  order: z.enum(['relevance','judgment_date']).optional(),
  identifier: z.object({kind:z.enum(['cnj','native']),value:z.string().trim().min(1).max(128),tribunal:z.string().max(40).nullable()}).optional(),
  fromDate: z.iso.date().optional(),
  toDate: z.iso.date().optional(),
}).refine((value) => !value.fromDate || !value.toDate || value.fromDate <= value.toDate, 'Período inválido.').default({});
export type SearchFilters = z.infer<typeof searchFiltersSchema>;
export const searchInputSchema = z.object({
  theme: z.string().trim().min(2).max(300),
  filters: searchFiltersSchema,
  includeSources: z.boolean().default(false),
  refreshSources: z.boolean().default(false),
  idempotencyKey: z.string().trim().min(1).max(120).optional(),
});
export type SearchInput = z.input<typeof searchInputSchema> | z.input<typeof startResearchInputSchema>;
export const corpusQuerySchema = z.object({
  theme: z.string().trim().min(2).max(300),
  filters: searchFiltersSchema,
  cursor: z.string().max(200).optional(),
});
export type CorpusQuery = z.input<typeof corpusQuerySchema>;

export type JudgmentSummary = {
  id: string;
  installationId: string;
  sourceJudgmentId: string;
  tribunal: string;
  courtUnit: string | null;
  caseNumber: string | null;
  title: string;
  decisionDate: string | null;
  sourceUrl: string | null;
  sourceStatus: ResearchSourceStatus;
  ementa: string | null;
  ementaVersionId: string | null;
  fullTextStatus: ResearchMaterialStatus;
  fullTextVersionId: string | null;
  decisionType?: DecisionType;
  judicialPublicationDate?: string | null;
  snapshot?: ResultCitationSnapshot;
};
export type ResearchJudgment = JudgmentSummary & {
  className: string | null;
  rapporteur: string | null;
  metadataRevision: number;
  sourceUpdatedAt: string | null;
  collectedAt: string;
};
export type ResearchMaterial = {
  id: string;
  judgmentId: string;
  kind: ResearchMaterialKind;
  status: ResearchMaterialStatus;
  currentVersionId: string | null;
  unavailableReason: string | null;
};
export type ResearchMaterialVersion = {
  id: string;
  materialId: string;
  sha256: string;
  mimeType: string;
  byteSize: number;
  storageKey: string | null;
  textContent: string | null;
  parserVersion: string;
  citationMetadata: { tribunal: string; courtUnit: string | null; caseNumber: string | null; title: string; decisionDate: string | null; sourceUrl: string | null };
  metadataRevision: number;
  sourceUrl: string | null;
  collectedAt: string;
  publishedAt: string | null;
};
export type ResearchChunk = {
  id: string;
  materialVersionId: string;
  ordinal: number;
  textContent: string;
  reference: string;
};
export type JudgmentDetail = ResearchJudgment & { materials: Array<ResearchMaterial & { version: ResearchMaterialVersion | null; chunks: ResearchChunk[] }> };
export type ResearchResult = JudgmentSummary & { resultId: string; position: number; origin: 'local' | 'source'; questionIds?: string[]; fit?: DocumentFit;comparisons?:Array<{questionId:string;fit:DocumentFit}>;passages?:z.infer<typeof publicResearchPassageSchema>[];availability?:{kind:'unavailable'|'restricted';reason:string} };
export type SearchProgress = { ready: number; pending: number; unavailable: number; failed: number; cancelled: number };
export type SearchPage = {
  id: string;
  pageNumber: number;
  status: 'queued' | 'running' | 'completed' | 'partial' | 'failed';
  results: ResearchResult[];
  nextCursor: string | null;
  totalReported: number | null;
  progress: SearchProgress;
  sourceError: string | null;
};
export type SearchHistoryItem = { id: string; theme: string; filters: SearchFilters; status: string; createdAt: string; pageCount: number; kind?: 'topic'|'identifier'|'document' };
export type ResearchSearchView = SearchHistoryItem & { includeSources: boolean; pages: SearchPage[]; document?: DocumentResearchView; criteria?: ResolvedCriteria;requestedPeriod?:z.infer<typeof requestedPeriodSchema> };
export type CorpusPage = { results: JudgmentSummary[]; nextCursor: string | null; total: number };

export type WebSearchMode = 'instant' | 'fast' | 'auto' | 'deep';
export type WebSearchResult = { title: string; url: string; host: string; publishedDate: string | null; excerpt: string };
export type WebSearchHistoryItem = { id: string; query: string; mode: WebSearchMode; createdAt: string; resultCount: number };
export type WebSearchView = WebSearchHistoryItem & { results: WebSearchResult[] };

export class ResearchError extends Error {
  constructor(public readonly code: 'forbidden' | 'not_found' | 'invalid_input' | 'source_disabled' | 'budget_exceeded' | 'unsupported' | 'conflict', message: string) {
    super(message);
    this.name = 'ResearchError';
  }
}

export const RESEARCH_DOCUMENT_LIMITS = Object.freeze({version:'research-document-v1',fileBytes:10*1024*1024,textCharacters:60_000,pages:100,questions:3,queriesPerQuestion:2,queries:6,hitsPerQuery:20,candidates:60,assessed:30,pageSize:20});
const opaqueId = z.string().min(1).max(128);
const selected = <T extends z.ZodType>(item:T) => z.discriminatedUnion('kind',[
  z.object({kind:z.literal('available')}),z.object({kind:z.literal('selected'),values:z.array(item).min(1).max(30).refine(values=>new Set(values).size===values.length,'Seleções repetidas.')}),
]);
export const decisionTypeSchema=z.enum(['acordao','decisao','sentenca','sumula','outros','unknown']);
export type DecisionType=z.infer<typeof decisionTypeSchema>;
export const requestedPeriodSchema=z.discriminatedUnion('kind',[
  z.object({kind:z.literal('any')}),
  z.object({kind:z.literal('relative'),amount:z.union([z.literal(1),z.literal(2),z.literal(3),z.literal(5)]),unit:z.enum(['month','year'])}),
  z.object({kind:z.literal('range'),from:z.iso.date(),to:z.iso.date()}).refine(value=>value.from<=value.to,'Período inválido.'),
]);
export const researchCriteriaSchema=z.object({tribunals:selected(z.string().trim().min(1).max(40)),decisionTypes:selected(decisionTypeSchema),installations:selected(opaqueId),period:requestedPeriodSchema,order:z.enum(['relevance','judgment_date'])});
export type ResearchCriteria=z.infer<typeof researchCriteriaSchema>;
export const resolvedCriteriaSchema=researchCriteriaSchema.omit({period:true}).extend({dateField:z.literal('judgment_date'),fromDate:z.iso.date().nullable(),toDate:z.iso.date().nullable(),anchorDate:z.iso.date()});
export type ResolvedCriteria=z.infer<typeof resolvedCriteriaSchema>;
export const defaultResearchCriteria:ResearchCriteria={tribunals:{kind:'available'},decisionTypes:{kind:'available'},installations:{kind:'available'},period:{kind:'any'},order:'relevance'};
export const documentScopeSchema=z.discriminatedUnion('kind',[
  z.object({kind:z.literal('whole')}),z.object({kind:z.literal('references'),references:z.array(z.string().min(1).max(100)).min(1).max(100)}),
  z.object({kind:z.literal('excerpt'),reference:z.string().min(1).max(100),text:z.string().min(1).max(RESEARCH_DOCUMENT_LIMITS.textCharacters)}),
]);
export const editorReferenceSchema=z.discriminatedUnion('kind',[
  z.object({kind:z.literal('artifact'),id:opaqueId}),z.object({kind:z.literal('case-page'),id:opaqueId,caseId:opaqueId}),
]);
export const documentSourceSchema=z.discriminatedUnion('kind',[
  z.object({kind:z.literal('vault'),documentId:opaqueId,expectedVersion:z.number().int().positive(),scope:documentScopeSchema}),
  z.object({kind:z.literal('editor'),ref:editorReferenceSchema,expectedVersion:z.number().int().positive(),scope:documentScopeSchema}),
]);
export type ResearchDocumentSource=z.infer<typeof documentSourceSchema>;
export const sourceIntentSchema=z.discriminatedUnion('kind',[z.object({kind:z.literal('corpus')}),z.object({kind:z.literal('official'),installations:z.array(opaqueId).min(1).max(30).refine(values=>new Set(values).size===values.length,'Fontes repetidas.')})]);
const startCommon={criteria:researchCriteriaSchema,idempotencyKey:z.string().trim().min(8).max(120),approvalId:z.uuid().optional()};
const identifierTargetSchema=z.object({kind:z.enum(['cnj','native']),value:z.string().trim().min(1).max(128),tribunal:z.string().max(40).nullable()});
export const startResearchInputSchema=z.discriminatedUnion('kind',[
  z.object({kind:z.literal('topic'),query:z.string().trim().min(2).max(300),sources:sourceIntentSchema,...startCommon}),
  z.object({kind:z.literal('identifier'),identifier:identifierTargetSchema,sources:sourceIntentSchema,...startCommon}),
  z.object({kind:z.literal('document'),source:documentSourceSchema,hint:z.string().trim().max(1000),...startCommon}),
]);
const legacyResearchStartSchema=searchInputSchema.extend({approvalId:z.uuid().optional()});
const researchStartUnionSchema=z.union([startResearchInputSchema,legacyResearchStartSchema]);
export const researchStartSchema=z.object({
  kind:z.enum(['topic','identifier','document']).optional(),
  query:z.string().trim().min(2).max(300).optional(),
  identifier:identifierTargetSchema.optional(),
  sources:sourceIntentSchema.optional(),
  source:documentSourceSchema.optional(),
  hint:z.string().trim().max(1000).optional(),
  criteria:researchCriteriaSchema.optional(),
  theme:z.string().trim().min(2).max(300).optional(),
  filters:searchFiltersSchema.optional(),
  includeSources:z.boolean().optional(),
  refreshSources:z.boolean().optional(),
  idempotencyKey:z.string().trim().min(1).max(120).optional(),
  approvalId:z.uuid().optional(),
}).check(payload=>{
  const parsed=('kind' in payload.value&&payload.value.kind!==undefined?startResearchInputSchema:legacyResearchStartSchema).safeParse(payload.value);
  if(!parsed.success){payload.issues.push(...parsed.error.issues as never[]);return;}
  payload.value=parsed.data;
}) as unknown as typeof researchStartUnionSchema;
export const inputSectionSchema=z.object({id:opaqueId,reference:z.string(),text:z.string()});
export const evidenceSpanSchema=z.object({id:opaqueId,sectionId:opaqueId,reference:z.string(),utf16Start:z.number().int().nonnegative(),utf16End:z.number().int().positive(),quote:z.string(),textDigest:z.string()});
export type ResearchEvidenceSpan=z.infer<typeof evidenceSpanSchema>;
export const researchStatementSchema=z.discriminatedUnion('kind',[
  z.object({kind:z.literal('reported_in_piece'),text:z.string().max(1000),basis:z.array(opaqueId).min(1).max(12)}),
  z.object({kind:z.literal('document_evidence'),text:z.string().max(1000),basis:z.array(opaqueId).min(1).max(12)}),
  z.object({kind:z.literal('person_allegation'),text:z.string().max(1000),receiptId:opaqueId}),
  z.object({kind:z.literal('unknown'),description:z.string().max(1000)}),
]);
export const questionSchema=z.object({id:opaqueId,wording:z.string().trim().min(3).max(500),origin:z.enum(['inferred_from_piece','person_reviewed']),basis:z.array(evidenceSpanSchema).max(12),facts:z.array(researchStatementSchema).max(12),proceduralContext:z.string().max(1000).nullable(),thesis:z.string().max(1000).nullable(),gaps:z.array(z.string().max(500)).max(12),queries:z.array(z.object({id:opaqueId,text:z.string().trim().min(2).max(300),purpose:z.enum(['main','counterpoint','distinction'])})).min(1).max(2)});
export type ResearchQuestion=z.infer<typeof questionSchema>;
export const documentPlanSchema=z.object({revision:z.number().int().nonnegative(),snapshotId:opaqueId,questions:z.array(questionSchema).min(1).max(3),criteria:resolvedCriteriaSchema,requestedPeriod:requestedPeriodSchema,inputDigest:z.string(),sources:sourceIntentSchema});
export type ResearchDocumentPlan=z.infer<typeof documentPlanSchema>;
export const reviewedQuestionSchema=questionSchema.pick({id:true,wording:true,thesis:true,queries:true});
export const confirmResearchDocumentSchema=z.object({searchId:opaqueId,expectedRevision:z.number().int().nonnegative(),questions:z.array(reviewedQuestionSchema).min(1).max(3).refine(questions=>new Set(questions.map(question=>question.id)).size===questions.length&&new Set(questions.flatMap(question=>question.queries.map(query=>query.id))).size===questions.reduce((total,question)=>total+question.queries.length,0),'Questões ou consultas repetidas.'),criteria:researchCriteriaSchema,sources:sourceIntentSchema,idempotencyKey:z.string().min(8).max(120),approvalId:z.uuid().optional()});
export const cancelResearchDocumentSchema=z.object({searchId:opaqueId,idempotencyKey:z.string().min(8).max(120),approvalId:z.uuid().optional()});
export const retryResearchDocumentSchema=cancelResearchDocumentSchema.extend({expectedRevision:z.number().int().nonnegative()});
export const documentFitSchema=z.discriminatedUnion('kind',[
  z.object({kind:z.literal('not_assessed'),reason:z.enum(['disabled','shadow','not_selected'])}),
  z.object({kind:z.literal('assessed'),legal:z.number().nullable(),factual:z.number().nullable(),procedural:z.number().nullable(),composite:z.number().nullable(),adequacy:z.enum(['adequate','partial']),compositionVersion:z.string(),stance:z.enum(['supports','opposes','mixed','unrelated','insufficient','not_requested']),reasons:z.array(z.string()),evidence:z.array(z.string()),limitations:z.array(z.string())}),
  z.object({kind:z.literal('insufficient_evidence'),limitations:z.array(z.string())}),z.object({kind:z.literal('failed'),reason:z.enum(['unavailable','budget_exceeded','invalid_output'])}),
]);
export type DocumentFit=z.infer<typeof documentFitSchema>;
export const resultCitationSnapshotSchema=z.object({schemaVersion:z.literal(2),materialVersionId:opaqueId.nullable(),materialDigest:z.string().nullable(),citation:z.object({tribunal:z.string(),courtUnit:z.string().nullable(),caseNumber:z.string().nullable(),title:z.string(),decisionDate:z.string().nullable(),judicialPublicationDate:z.string().nullable(),sourceUrl:z.string().nullable(),decisionType:decisionTypeSchema,sourceJudgmentId:z.string()}),ementa:z.string().nullable(),identity:z.enum(['consistent','needs_review','conflict']),snippet:z.object({text:z.string(),reference:z.string(),highlights:z.array(z.object({utf16Start:z.number().int().nonnegative(),utf16End:z.number().int().nonnegative()}))}),coverage:z.enum(['ementa','full_text_excerpt','metadata'])});
export type ResultCitationSnapshot=z.infer<typeof resultCitationSnapshotSchema>;
export const documentResearchStateSchema=z.discriminatedUnion('kind',[
  z.object({kind:z.literal('preparing'),progress:z.enum(['waiting_for_extraction','capturing_input'])}),z.object({kind:z.literal('planning')}),z.object({kind:z.literal('review'),plan:documentPlanSchema}),
  z.object({kind:z.literal('retrieving'),completedQueries:z.number(),totalQueries:z.number()}),z.object({kind:z.literal('assessing'),examined:z.number(),selected:z.number()}),
  z.object({kind:z.literal('ready'),coverage:z.string()}),z.object({kind:z.literal('partial'),coverage:z.string(),reason:z.string()}),
  z.object({kind:z.literal('interrupted'),reason:z.enum(['dispatch_uncertain','session_ended','source_changed']),resumable:z.boolean()}),
  z.object({kind:z.literal('failed'),reason:z.enum(['invalid_file','no_text','needs_scope','model_unavailable','invalid_plan','storage_failure','insufficient_credits'])}),z.object({kind:z.literal('cancelled')}),z.object({kind:z.literal('restricted')}),
]);
export const documentResearchViewSchema=z.object({revision:z.number().int().nonnegative(),state:documentResearchStateSchema,sourceTitle:z.string().nullable(),sourceVersion:z.number().int().nullable(),coverage:z.object({usedReferences:z.array(z.string()),omittedReferences:z.array(z.string()),characters:z.number()}).nullable(),plan:documentPlanSchema.nullable(),retryWarning:z.string().nullable(),historical:z.boolean().default(false)});
export type DocumentResearchView=z.infer<typeof documentResearchViewSchema>;

/** Calendar subtraction clamps to the final civil day of the target month (America/Sao_Paulo). */
export function resolveResearchCriteria(criteria:ResearchCriteria,now=new Date()):ResolvedCriteria {
  const anchorDate=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  let fromDate:string|null=null,toDate:string|null=null;
  if(criteria.period.kind==='range'){fromDate=criteria.period.from;toDate=criteria.period.to;}
  if(criteria.period.kind==='relative') {
    const [year,month,day]=anchorDate.split('-').map(Number);
    const target=new Date(Date.UTC(year,month-1-(criteria.period.unit==='year'?criteria.period.amount*12:criteria.period.amount),1));
    const last=new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0)).getUTCDate();
    target.setUTCDate(Math.min(day,last));fromDate=target.toISOString().slice(0,10);toDate=anchorDate;
  }
  return {tribunals:criteria.tribunals,decisionTypes:criteria.decisionTypes,installations:criteria.installations,order:criteria.order,dateField:'judgment_date',fromDate,toDate,anchorDate};
}
export function criteriaFilters(criteria:ResolvedCriteria):SearchFilters {
  return { ...(criteria.tribunals.kind==='selected'?{courts:criteria.tribunals.values}:{}),...(criteria.decisionTypes.kind==='selected'?{decisionTypes:criteria.decisionTypes.values}:{}),...(criteria.installations.kind==='selected'?{installations:criteria.installations.values}:{}),order:criteria.order,...(criteria.fromDate?{fromDate:criteria.fromDate}:{}),...(criteria.toDate?{toDate:criteria.toDate}:{})};
}
export function normalizeResearchIdentifier(kind:'cnj'|'native',value:string):string {
  const normalized=kind==='cnj'?value.replace(/[^0-9]/g,''):value.normalize('NFKC').toLocaleUpperCase('pt-BR').replace(/[^\p{L}\p{N}]/gu,'');
  if(kind==='cnj'?(!/^(?:\d{20}|\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4})$/.test(value.trim())):normalized.length<1)throw new ResearchError('invalid_input','Informe um identificador completo no formato escolhido.');
  return normalized;
}

export const judgmentSummarySchema=z.object({id:z.string(),installationId:z.string(),sourceJudgmentId:z.string(),tribunal:z.string(),courtUnit:z.string().nullable(),caseNumber:z.string().nullable(),title:z.string(),decisionDate:z.string().nullable(),sourceUrl:z.string().nullable(),sourceStatus:z.enum(researchSourceStatuses),ementa:z.string().nullable(),ementaVersionId:z.string().nullable(),fullTextStatus:z.enum(researchMaterialStatuses),fullTextVersionId:z.string().nullable(),decisionType:decisionTypeSchema.optional(),judicialPublicationDate:z.string().nullable().optional(),snapshot:resultCitationSnapshotSchema.optional()});
export const publicResearchPassageSchema=z.object({id:z.string(),materialVersionId:z.string(),reference:z.string(),text:z.string(),utf16Start:z.number().int().nonnegative(),utf16End:z.number().int().nonnegative(),textDigest:z.string()});
export const researchResultSchema=judgmentSummarySchema.extend({resultId:z.string(),position:z.number(),origin:z.enum(['local','source']),questionIds:z.array(z.string()).optional(),fit:documentFitSchema.optional(),comparisons:z.array(z.object({questionId:z.string(),fit:documentFitSchema})).max(3).optional(),passages:z.array(publicResearchPassageSchema).max(3).optional(),availability:z.object({kind:z.enum(['unavailable','restricted']),reason:z.string()}).optional()});
export const researchProgressSchema=z.object({ready:z.number(),pending:z.number(),unavailable:z.number(),failed:z.number(),cancelled:z.number()});
export const researchPageSchema=z.object({id:z.string(),pageNumber:z.number(),status:z.enum(['queued','running','completed','partial','failed']),results:z.array(researchResultSchema),nextCursor:z.string().nullable(),totalReported:z.number().nullable(),progress:researchProgressSchema,sourceError:z.string().nullable()});
export const researchHistorySchema=z.object({id:z.string(),theme:z.string(),filters:searchFiltersSchema,status:z.string(),createdAt:z.string(),pageCount:z.number(),kind:z.enum(['topic','identifier','document']).optional()});
export const researchSearchViewSchema=researchHistorySchema.extend({includeSources:z.boolean(),pages:z.array(researchPageSchema),document:documentResearchViewSchema.optional(),criteria:resolvedCriteriaSchema.optional(),requestedPeriod:requestedPeriodSchema.optional()});
export const researchCatalogSchema=z.object({tribunals:z.array(z.string()),decisionTypes:z.array(decisionTypeSchema),installations:z.array(z.object({id:z.string(),tribunal:z.string(),name:z.string(),materials:z.number(),lastCollectedAt:z.string().nullable(),filters:z.literal('corpus'),coverage:z.string(),externalSearch:z.boolean().default(false)}))});
/** A judgment as the reader opens it: its summary, then each material (ementa, inteiro teor) with its pinned version and text. */
export const judgmentDetailSchema=judgmentSummarySchema.extend({
  className: z.string().nullable(), rapporteur: z.string().nullable(), metadataRevision: z.number(),
  sourceUpdatedAt: z.string().nullable(), collectedAt: z.string(),
  materials: z.array(z.object({
    id: z.string(), judgmentId: z.string(), kind: z.enum(researchMaterialKinds),
    status: z.enum(researchMaterialStatuses), currentVersionId: z.string().nullable(), unavailableReason: z.string().nullable(),
    version: z.object({
      id: z.string(), materialId: z.string(), sha256: z.string(), mimeType: z.string(),
      byteSize: z.number(), textContent: z.string().nullable(),
      originalAvailable: z.boolean(),
      parserVersion: z.string(), sourceUrl: z.string().nullable(), collectedAt: z.string(), publishedAt: z.string().nullable(),
    }).nullable(),
    chunks: z.array(z.object({ id: z.string(), materialVersionId: z.string(), ordinal: z.number(), textContent: z.string(), reference: z.string() })),
  })),
});
export type JudgmentDetailView=z.infer<typeof judgmentDetailSchema>;
