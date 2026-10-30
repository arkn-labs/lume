import { Inicio } from '@/components/inicio/inicio';
import { greeting } from '@/components/inicio/drive-recents';
import { officePage } from '@/components/lume/canvas-leaf';
import { requireWorkspace } from '@/lib/session';

export const metadata = { title: "Início" };

/** The server does not know the person's zone; offices are in Brazil, so it greets by Brasília's hour. */
const SERVER_GREETING_ZONE = 'America/Sao_Paulo';

export default officePage('/app/command-center', async () => {
  const { user } = await requireWorkspace();
  return <Inicio name={user.name ?? ''} serverGreeting={greeting(new Date(), SERVER_GREETING_ZONE)} />;
});
