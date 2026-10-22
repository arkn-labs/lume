import { requireWorkspace } from '@/lib/session';
import { Inicio } from '@/components/inicio/inicio';

import { lumeWork } from './data';
import { officePage } from '@/components/lume/canvas-leaf';

export const metadata = { title: "Início" };

async function HomePage() {
  const workspace = await requireWorkspace();
  const work = await lumeWork(workspace.office.officeId, workspace.user.id);
  return <Inicio lume={work} />;
}

export default officePage('/app/command-center', HomePage);
