import type { CitationLaw } from './laws';

/** Where a source the Lume consulted came from. */
export type CitationSourceKind = 'web_jurisprudence' | 'web' | 'vault';
export type CitationKind = 'statute' | 'precedent';
/**
 * verified: the source the Lume consulted is the one cited and backs the paragraph.
 * weak: it is the source, but backs the paragraph only partly, or Jev is unsure.
 * contradicted: the source says the opposite.
 * no_source: nothing the Lume consulted is this authority; it came from memory.
 * unchecked: sources may exist, but Jev did not judge them (disabled, shadow or unavailable).
 */
export type CitationStatus = 'verified' | 'weak' | 'contradicted' | 'no_source' | 'unchecked';
export type CitationItem = {
  id: string; text: string; paragraph: string; kind: CitationKind | null; status: CitationStatus; confidence: number | null;
  source: { title: string; url: string | null; kind: CitationSourceKind; hasContent?: boolean } | null;
  /** The law an article belongs to, with its official text; absent on items saved before it existed. */
  law?: CitationLaw | null;
};
export type CitationReview = { status: 'evaluated' | 'partial' | 'disabled' | 'unavailable'; items: CitationItem[]; mentions: number };
