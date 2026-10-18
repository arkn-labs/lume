import { officePage } from '@/components/lume/canvas-leaf';
import { PetitionModelsLibrary } from '@/components/petition-models/library';

export const metadata = { title: 'Modelos de petição' };

function PetitionModelsPage() { return <PetitionModelsLibrary />; }

export default officePage('/app/petition-models', PetitionModelsPage);
