import type { ProfileView } from '@k5/contracts/research/case-profile';
import type { ProfileChange } from './research';

/** A fact of the case backed by one of its files. */
export type DocumentedFact = { id: string | null; text: string; documentIds: string[]; chunkIds: string[] };
export type PlainEntry = { id: string | null; text: string };
/** The profile as the form edits it, as the web's draft. */
export type ProfileDraft = { legalQuestion: string; objective: string; thesis: string; documentedFacts: DocumentedFact[]; allegedFacts: PlainEntry[]; gaps: PlainEntry[] };

export const emptyDraft = (): ProfileDraft => ({ legalQuestion: '', objective: '', thesis: '', documentedFacts: [], allegedFacts: [], gaps: [] });

type Scalar = 'legalQuestion' | 'objective' | 'thesis';
/** Whether the person cannot see this part of a restricted profile; the server keeps it as it is. */
export const withheld = (profile: ProfileView | null, key: Scalar) => profile?.kind === 'restricted' && profile.scalars[key].state === 'withheld';

function scalar(profile: ProfileView, key: Scalar) {
  if (profile.kind === 'complete') return profile[key] ?? '';
  const value = profile.scalars[key];
  return value.state === 'visible' ? value.value ?? '' : '';
}

/** The saved profile in the form's shape, each entry with its id so a save keeps it. */
export function draftOf(profile: ProfileView | null): ProfileDraft {
  if (!profile) return emptyDraft();
  return {
    legalQuestion: scalar(profile, 'legalQuestion'), objective: scalar(profile, 'objective'), thesis: scalar(profile, 'thesis'),
    documentedFacts: profile.documentedFacts.map((fact, index) => ({ id: profile.entryIds.documentedFacts[index] ?? null, text: fact.text, documentIds: fact.documentIds, chunkIds: fact.chunkIds ?? [] })),
    allegedFacts: profile.allegedFacts.map((text, index) => ({ id: profile.entryIds.allegedFacts[index] ?? null, text })),
    gaps: profile.gaps.map((text, index) => ({ id: profile.entryIds.gaps[index] ?? null, text })),
  };
}

export const sameDraft = (a: ProfileDraft, b: ProfileDraft) => JSON.stringify(a) === JSON.stringify(b);

/** A comparison of facts needs the question, the objective and at least one fact. */
export const incompleteDraft = (draft: ProfileDraft) => !draft.legalQuestion.trim() || !draft.objective.trim()
  || (!draft.documentedFacts.some(fact => fact.text.trim()) && !draft.allegedFacts.some(fact => fact.text.trim()));

/**
 * What the web's "Salvar e revisar perfil" sends: the filled entries with their ids, the ids of the removed ones, and
 * only the parts the person can see. A documented fact without a file is refused before it is sent.
 */
export function profileChange(profile: ProfileView | null, draft: ProfileDraft): ProfileChange {
  const facts = draft.documentedFacts.filter(fact => fact.text.trim());
  const alleged = draft.allegedFacts.filter(fact => fact.text.trim());
  const gaps = draft.gaps.filter(fact => fact.text.trim());
  if (facts.some(fact => !fact.documentIds.length)) throw new Error('Associe um arquivo a cada fato documentado.');
  const entryIds = { documentedFacts: facts.map(fact => fact.id), allegedFacts: alleged.map(fact => fact.id), gaps: gaps.map(fact => fact.id) };
  const used = new Set(Object.values(entryIds).flat());
  const deletedEntryIds = profile ? Object.values(profile.entryIds).flat().filter((id): id is string => Boolean(id) && !used.has(id)) : [];
  const scalars: Partial<Record<Scalar, string | null>> = {};
  for (const key of ['legalQuestion', 'objective', 'thesis'] as const) {
    if (!withheld(profile, key)) scalars[key] = key === 'thesis' ? draft.thesis.trim() || null : draft[key].trim();
  }
  return {
    expectedVersion: profile?.version ?? 0, readToken: profile?.readToken, ...scalars as Pick<ProfileChange, Scalar>,
    entryIds, deletedEntryIds,
    documentedFacts: facts.map(fact => ({ text: fact.text.trim(), documentIds: fact.documentIds, chunkIds: fact.chunkIds })),
    allegedFacts: alleged.map(fact => fact.text.trim()), gaps: gaps.map(fact => fact.text.trim()),
    documentIds: [...new Set(facts.flatMap(fact => fact.documentIds))],
  };
}
