import { z } from 'zod';
import { profileView } from './case-profile';
import { researchCaseAssessment, researchCaseReference } from './case-references';
import { judgmentDetailSchema, researchHistorySchema, researchPageSchema, researchSearchViewSchema } from './jurisprudence';
import { trademarkDetail, trademarkHistoryItem, trademarkSearchView, trademarkUpload } from './trademarks';

/** The bodies of Pesquisa's HTTP answers, as the native app checks them. */
export const researchApi = {
  history: z.object({ searches: z.array(researchHistorySchema) }),
  trademarkHistory: z.object({ searches: z.array(trademarkHistoryItem) }),
  trademarkSearch: z.object({ search: trademarkSearchView }),
  trademark: z.object({ trademark: trademarkDetail }),
  trademarkUpload: z.object({ upload: trademarkUpload }),
  search: z.object({ search: researchSearchViewSchema }),
  page: z.object({ page: researchPageSchema }),
  judgment: z.object({ judgment: judgmentDetailSchema }),
  material: z.object({ jobId: z.string().nullable(), status: z.string() }),
  profile: z.object({ profile: profileView.nullable() }),
  savedProfile: z.object({ profile: profileView }),
  assessment: z.object({ assessment: researchCaseAssessment }),
  reference: z.object({ reference: researchCaseReference }),
  references: z.object({ references: z.array(researchCaseReference) }),
  removed: z.object({ success: z.boolean() }),
};
export type ResearchSearchView = z.infer<typeof researchSearchViewSchema>;
