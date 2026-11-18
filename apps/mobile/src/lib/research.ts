import { useEffect, useState } from 'react';
import { researchApi } from '@k5/contracts/research/api';
import type { ProfileView } from '@k5/contracts/research/case-profile';
import type { ResearchCaseAssessmentView, ResearchCaseReferenceView, ResearchReferencePurpose } from '@k5/contracts/research/case-references';
import { researchCatalogSchema, type JudgmentDetailView, type ResearchCriteria } from '@k5/contracts/research/jurisprudence';
import { researchReleaseSchema } from '@k5/contracts/research/release';
import { checkedRequest } from './checked-request';
import { newPortalKey } from './portal';

const request = checkedRequest('/api/research/');
const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });

/** The server's ids for one attempt: a retry with the same key makes no second search or reference. */
export const newResearchKey = newPortalKey;

/** Whether the server offers Pesquisa: the web hides the module, and the app too, until it is released. */
export const researchRelease = () => request('release', researchReleaseSchema);

/** `null` while asking; afterwards the server's answer, and false when it could not be read. */
export function useResearchRelease() {
  const [released, setReleased] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    researchRelease().then(body => { if (live) setReleased(body.released); }).catch(() => { if (live) setReleased(false); });
    return () => { live = false; };
  }, []);
  return released;
}

/** The person's jurisprudence searches and trademark searches, as /app/research lists them. */
export async function researchHistory() {
  const [judgments, trademarks] = await Promise.all([
    request('searches', researchApi.history),
    // The trademark history has no route of its own; the web's client reads it through the capability.
    checkedRequest('/api/capabilities/')('k5_research_list_trademark_searches', researchApi.trademarkHistory, post({})),
  ]);
  return { judgments: judgments.searches, trademarks: trademarks.searches };
}

/** The courts, decision types and sources of the local collection, for the search's criteria. */
export const researchCatalog = () => request('operations/catalog', researchCatalogSchema, post({}));

const searchBody = researchApi.search;
export type { ResearchSearchView as ResearchSearch } from '@k5/contracts/research/api';

export const getResearchSearch = (searchId: string) => request('operations/search', searchBody, post({ searchId })).then(body => body.search);

/** What "Pesquisar jurisprudência" sends: a theme or an exact number, in the local collection or also the official sources. */
export type JurisprudenceQuery =
  | { kind: 'topic'; query: string; sources: { kind: 'corpus' } | { kind: 'official'; installations: string[] } }
  | { kind: 'identifier'; identifier: { kind: 'cnj' | 'native'; value: string; tribunal: null }; sources: { kind: 'corpus' } };

export const startResearchSearch = (query: JurisprudenceQuery, criteria: ResearchCriteria, idempotencyKey: string) =>
  request('searches', searchBody, post({ ...query, criteria, idempotencyKey })).then(body => body.search);

/** The next page of saved results; the search is read again after it. */
export const requestResearchPage = (searchId: string, cursor: string | undefined) =>
  request(`searches/${encodeURIComponent(searchId)}/pages`, researchApi.page, post({ searchId, cursor, idempotencyKey: newResearchKey() }));

const judgmentBody = researchApi.judgment;
export type Judgment = JudgmentDetailView;

/** A judgment as the reader opens it; with the search, the version pinned by that search. */
export const getJudgment = (judgmentId: string, searchId?: string) =>
  request('operations/judgment', judgmentBody, post({ judgmentId, ...(searchId ? { searchId } : {}) })).then(body => body.judgment);

/** "Tentar obter": asks the source for the ementa or the inteiro teor again. */
export const requestMaterial = (judgmentId: string, kind: 'ementa' | 'full_text', searchId?: string) =>
  request('materials', researchApi.material, post({ judgmentId, kind, ...(searchId ? { searchId } : {}), idempotencyKey: newResearchKey() }));

const casePath = (caseId: string) => `cases/${encodeURIComponent(caseId)}`;

/** The case's factual profile, which a comparison with a judgment needs first. */
export const getCaseProfile = (caseId: string) => request(`${casePath(caseId)}/profile`, researchApi.profile).then(body => body.profile);

/** What "Salvar e revisar perfil" sends; the server keeps the withheld parts of a restricted profile. */
export type ProfileChange = {
  expectedVersion: number; readToken?: string; legalQuestion?: string; objective?: string; thesis?: string | null;
  documentedFacts: { text: string; documentIds: string[]; chunkIds: string[] }[]; allegedFacts: string[]; gaps: string[]; documentIds: string[];
  entryIds: { documentedFacts: (string | null)[]; allegedFacts: (string | null)[]; gaps: (string | null)[] }; deletedEntryIds: string[];
};
export const saveCaseProfile = (caseId: string, change: ProfileChange): Promise<ProfileView> =>
  request(`${casePath(caseId)}/profile`, researchApi.savedProfile, { method: 'PUT', body: JSON.stringify({ ...change, idempotencyKey: newResearchKey() }) }).then(body => body.profile);

const assessmentBody = researchApi.assessment;
export type Assessment = ResearchCaseAssessmentView;

/** "Avaliar pertinência": compares the case's profile with one version of the judgment. */
export const assessMaterial = (caseId: string, materialVersionId: string) =>
  request(`${casePath(caseId)}/assessments`, assessmentBody, post({ materialVersionId, idempotencyKey: newResearchKey() })).then(body => body.assessment);
export const getAssessment = (assessmentId: string) => request(`assessments/${encodeURIComponent(assessmentId)}`, assessmentBody).then(body => body.assessment);

const referenceBody = researchApi.reference;
export type Reference = ResearchCaseReferenceView;

/** The judgments pinned to a case, as the web's case references list them. */
export const listCaseReferences = (caseId: string) =>
  request(`${casePath(caseId)}/references`, researchApi.references).then(body => body.references);

/** Pins a version of the judgment to the case; `bypassEvaluation` when the comparison gave no verdict. */
export const addCaseReference = (caseId: string, input: { materialVersionId: string; purpose: ResearchReferencePurpose; notes: string; assessmentId: string; bypassEvaluation: boolean }, idempotencyKey: string) =>
  request(`${casePath(caseId)}/references`, referenceBody, post({ ...input, idempotencyKey })).then(body => body.reference);

/** Changes the purpose, and the note when the person can read it. */
export const updateCaseReference = (reference: Reference, change: { purpose: ResearchReferencePurpose; notes?: string }) =>
  request(`references/${encodeURIComponent(reference.id)}`, referenceBody, {
    method: 'PATCH',
    body: JSON.stringify({ expectedVersion: reference.version, purpose: change.purpose, ...(change.notes !== undefined && reference.notesState === 'visible' ? { notes: change.notes, readToken: reference.readToken } : {}), idempotencyKey: newResearchKey() }),
  }).then(body => body.reference);

/** "Remover vínculo": the judgment stays in the collection. */
export const removeCaseReference = (reference: Reference) =>
  request(`references/${encodeURIComponent(reference.id)}`, researchApi.removed, {
    method: 'DELETE', body: JSON.stringify({ expectedVersion: reference.version, idempotencyKey: newResearchKey() }),
  });
