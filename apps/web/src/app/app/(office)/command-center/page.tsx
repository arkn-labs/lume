import { Inicio } from '@/components/inicio/inicio';
import { greeting } from '@/components/inicio/drive-recents';
import { officePage } from '@/components/lume/canvas-leaf';
import { requireWorkspace } from '@/lib/session';
import { planTaskModel } from '@/lib/ai-connections';
import { planReadsImages } from '@/lib/ai-assignments-core';
import { voiceNoteAvailable } from '@/lib/audio-transcription';

export const metadata = { title: "Início" };

/** The server does not know the person's zone; offices are in Brazil, so it greets by Brasília's hour. */
const SERVER_GREETING_ZONE = 'America/Sao_Paulo';

export default officePage('/app/command-center', async () => {
  const { user } = await requireWorkspace();
  // The same modalities the panel's composer gets: Início attaches files and records audio too.
  const [chatPlan, transcriptionPlan] = await Promise.all([planTaskModel('agent.chat').catch(() => null), planTaskModel('transcription.voice_note').catch(() => null)]);
  const modalities = { image: chatPlan ? planReadsImages(chatPlan) : false, audio: await voiceNoteAvailable(transcriptionPlan) };
  return <Inicio name={user.name ?? ''} serverGreeting={greeting(new Date(), SERVER_GREETING_ZONE)} modalities={modalities} />;
});
