import 'server-only';
import { z } from 'zod';

/**
 * Whisper on Workers AI, through the Worker's own AI binding: the last resort for the transcription
 * task when the platform has no connection that hears audio (only Claude, say). It needs no key and
 * no connection; Cloudflare bills the account. Node development has no binding, so there it is absent
 * and the microphone stays off as before.
 */
export const WORKERS_AI_TRANSCRIPTION_MODEL = '@cf/openai/whisper-large-v3-turbo';

type WorkersAi = { run(model: string, input: { audio: string; language: string; task: string; vad_filter: boolean }): Promise<unknown> };
const binding = z.object({
  LUME_HELP_AI: z.custom<WorkersAi>(value => value !== null && typeof value === 'object' && 'run' in value && typeof value.run === 'function'),
});
const output = z.object({ text: z.string() });

export async function workersAi(): Promise<WorkersAi | null> {
  try {
    const { env } = await import(/* webpackIgnore: true */ 'cloudflare:workers');
    const parsed = binding.safeParse(env);
    return parsed.success ? parsed.data.LUME_HELP_AI : null;
  } catch { return null; }
}

export async function transcribeWithWorkersAi(ai: WorkersAi, bytes: Buffer, signal?: AbortSignal) {
  const work = ai.run(WORKERS_AI_TRANSCRIPTION_MODEL, { audio: bytes.toString('base64'), language: 'pt', task: 'transcribe', vad_filter: true });
  const limit = AbortSignal.any([AbortSignal.timeout(60_000), ...(signal ? [signal] : [])]);
  let onAbort: (() => void) | undefined;
  try {
    const result = await Promise.race([work, new Promise<never>((_, reject) => {
      onAbort = () => reject(limit.reason instanceof Error ? limit.reason : new Error('transcription_timeout'));
      if (limit.aborted) onAbort(); else limit.addEventListener('abort', onAbort, { once: true });
    })]);
    return output.parse(result).text.trim().slice(0, 8000);
  } finally {
    if (onAbort) limit.removeEventListener('abort', onAbort);
  }
}
