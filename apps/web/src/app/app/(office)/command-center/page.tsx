import { Inicio } from '@/components/inicio/inicio';
import { officePage } from '@/components/lume/canvas-leaf';

export const metadata = { title: "Início" };

export default officePage('/app/command-center', () => <Inicio />);
