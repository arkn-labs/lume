import { officePage } from '@/components/lume/canvas-leaf';
import { DatasetReview } from '@/components/dataset-review/review';

export const metadata = { title: 'Revisão de exemplos' };

function DatasetReviewPage() { return <DatasetReview />; }

export default officePage('/app/dataset-review', DatasetReviewPage);
