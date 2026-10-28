import { Inicio } from '@/components/inicio/inicio';
import { officePage } from '@/components/lume/canvas-leaf';
import { requireWorkspace } from '@/lib/session';

export const metadata = { title: "Início" };

export default officePage('/app/command-center', async () => {
  const { user } = await requireWorkspace();
  return <Inicio name={user.name ?? ''} />;
});
