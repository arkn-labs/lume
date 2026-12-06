export interface ConfusableEntity {
  name: string;
  domain?: string;
  terms?: string[];
}

export interface CompetitorEntry {
  domain: string;
  aliases?: string[];
}

export interface AudienceEntry {
  title: string;
  blurb: string;
}

export interface BrandConfig {
  brand: string;
  aliases?: string[];
  domain: string;
  sells: string;
  description: string;
  buyers: string;
  market: string;
  language?: string;
  pricing_path?: string;
  devtool?: boolean;
  docs?: string;
  audiences?: AudienceEntry[];
  not_confused_with?: Array<string | ConfusableEntity>;
  banned_category_terms?: string[];
  competitors: Record<string, string | CompetitorEntry>;
}

export type PromptGroup = "category" | "problem" | "branded";

export type PromptFit = "fit" | "low-fit" | "non-fit";

export interface PromptRow {
  id: string;
  question: string;
  job: string;
  capability: string;
  type: string;
  group: PromptGroup;
  buyerContext: string;
  fit: PromptFit;
  isBranded: boolean;
}

export interface PromptValidationIssue {
  id: string;
  severity: "error" | "warning";
  rule: string;
  message: string;
}

export interface PromptValidationResult {
  valid: boolean;
  totalPrompts: number;
  discoveryCount: number;
  brandedCount: number;
  categoryCount: number;
  problemCount: number;
  issues: PromptValidationIssue[];
}

export type LossClassification =
  | "missing_information"
  | "weak_positioning"
  | "missing_third_party_coverage"
  | "wrong_facts"
  | "technical_access"
  | "not_a_fit";

export interface AnswerRow {
  engine: string;
  id: string;
  run: number;
  file: string;
  prompt: string;
  job: string;
  capability: string;
  type: string;
  group: PromptGroup | "";
  isBranded: boolean;
  brand_named: boolean;
  brand_position_among_named: number | null;
  own_site_cited: boolean;
  named_in_order: string[];
  names_no_tracked_brand: boolean;
  cited_urls: string[];
  cited_domains: string[];
  search_queries: string[];
  mentions_skipped_as_other_product: string[];
  recommended: string[] | null;
  recommended_as_matched?: string[];
  label: "recommended" | "mentioned" | "not_named" | null;
  loss_classification?: LossClassification | null;
  notes?: string;
}

export interface BucketSummary {
  answers: number;
  brand_named: string;
  own_site_cited: string;
  recommended?: string;
}

export interface ScoreSummary {
  generated_at: string;
  answers_dir: string;
  answers: number;
  branded_answers: number;
  brand_named: string;
  own_site_cited: string;
  named_first: string;
  times_named_per_brand: Record<string, number>;
  by_engine: Record<string, BucketSummary>;
  by_type: Record<string, BucketSummary>;
  by_group: Record<string, BucketSummary>;
  by_capability: Record<string, BucketSummary>;
  top_cited_third_party_domains: Array<[string, number]>;
  top_cited_third_party_urls: Array<[string, number]>;
  answers_naming_no_tracked_brand: string[];
  recommended_lists_filled: string;
  recommended_names_matching_no_tracked_brand: Record<string, number>;
  brand_recommended?: string;
  brand_mentioned_not_recommended?: string;
  brand_recommended_first?: string;
  brand_positions_when_recommended?: string[];
  share_of_voice?: Record<string, string>;
  recommended_no_vendor?: string[];
  query_fanout_brands?: Record<string, number>;
  skipped_files: string[];
}

export interface ScoreResults {
  brand: string;
  summary: ScoreSummary;
  answers: AnswerRow[];
}

export type OutreachSourceKind =
  | "youtube"
  | "reddit"
  | "directory"
  | "editorial"
  | "community"
  | "official";

export interface OutreachTarget {
  url: string;
  domain: string;
  kind: OutreachSourceKind;
  citedCount: number;
  highIntentCitedCount: number;
  questionIds: string[];
  engines: string[];
  competitorsInAnswers: string[];
  brandMentionedInAnswers: boolean;
}
