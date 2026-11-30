import { requireOptionalNativeModule } from 'expo';
import { File } from 'expo-file-system';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiRequestError, sessionEnded, sessionHeaders } from './api';
import { SERVER_URL } from './config';
import { USAGE_LIMIT_STATUS, appUsageMessage } from './usage-limit';

// A build made before expo-audio has no ExpoAudio module, and importing the package there throws, so it is only
// loaded when the module is in the build. Without it the composer shows no microphone.
const audio = requireOptionalNativeModule('ExpoAudio') ? (require('expo-audio') as typeof import('expo-audio')) : null;

export type VoiceState = 'idle' | 'recording' | 'transcribing';

export type VoiceRecorder = {
  state: VoiceState;
  seconds: number;
  /** The newest loudness readings, from 0 to 1, oldest first. */
  levels: number[];
  start: () => Promise<void>;
  finish: () => void;
  cancel: () => void;
};

type Options = {
  /** The conversation the recording is for; the server bills the transcription to it. */
  conversationId: () => Promise<string>;
  onText: (text: string) => void;
  onError: (message: string) => void;
};

const MAX_SECONDS = 10 * 60;
const BARS = 24;
const STATUS_INTERVAL_MS = 100;
// Android records MPEG-4 with AAC; the server takes it as audio/mp4.
const MEDIA_TYPE = 'audio/mp4';
const SILENCE_DB = -60;
export const MICROPHONE_DENIED = 'O Lume não tem acesso ao microfone. Para gravar, libere o microfone para o Lume nas configurações do aparelho.';
const TRANSCRIPTION_FAILED = 'Não foi possível transcrever o áudio. Tente de novo ou escreva a mensagem.';

/** A metering reading in decibels, lifted so a normal voice fills most of the bar, as on the web. */
const level = (decibels: number | undefined) => (decibels === undefined ? 0 : Math.min(1, Math.max(0, (decibels - SILENCE_DB) / -SILENCE_DB) ** 1.5 * 1.3));

/** Sends the recording to be transcribed and returns the text; nothing is stored on the server. */
export async function transcribeRecording(conversationId: string, uri: string): Promise<string> {
  const file = new File(uri);
  let response: Response;
  try {
    response = await fetch(`${SERVER_URL}/api/chat/transcribe`, {
      method: 'POST',
      body: await file.bytes(),
      credentials: 'omit',
      headers: { ...await sessionHeaders(), 'content-type': MEDIA_TYPE, 'x-lume-conversation-id': conversationId },
    });
  } catch {
    throw new ApiRequestError(0, 'Não foi possível enviar o áudio. Confira a internet e tente novamente.');
  } finally {
    try { file.delete(); } catch { /* The recording lives in the app's cache, which the system clears anyway. */ }
  }
  const body = await response.json().catch(() => null) as { text?: string; error?: string } | null;
  if (response.status === 401) await sessionEnded();
  if (response.status === USAGE_LIMIT_STATUS) throw new ApiRequestError(response.status, appUsageMessage(body?.error));
  if (!response.ok) throw new ApiRequestError(response.status, body?.error ?? TRANSCRIPTION_FAILED);
  const text = body?.text?.trim() ?? '';
  if (!text) throw new ApiRequestError(response.status, 'Não foi possível entender o áudio. Tente de novo, mais perto do microfone.');
  return text;
}

function useNoRecorder(): VoiceRecorder | null {
  return null;
}

/**
 * The composer's microphone, as on the web: recording shows the time and a level meter, finishing sends the audio
 * to be transcribed and hands back the text, and cancelling drops it.
 */
function useAudioRecorder({ conversationId, onText, onError }: Options): VoiceRecorder | null {
  const native = audio!;
  const recorder = native.useAudioRecorder({ ...native.RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64000, isMeteringEnabled: true });
  const status = native.useAudioRecorderState(recorder, STATUS_INTERVAL_MS);
  const [state, setState] = useState<VoiceState>('idle');
  const [levels, setLevels] = useState<number[]>(() => new Array<number>(BARS).fill(0));
  const callbacks = useRef({ conversationId, onText, onError });
  useEffect(() => { callbacks.current = { conversationId, onText, onError }; });
  const busy = useRef(false);

  const seconds = state === 'recording' ? Math.floor(status.durationMillis / 1000) : 0;
  useEffect(() => {
    if (state === 'recording') setLevels(current => [...current.slice(1), level(status.metering)]);
  }, [state, status.durationMillis, status.metering]);

  const stopRecorder = useCallback(async () => {
    try { await recorder.stop(); } catch { /* Already stopped. */ }
    await native.setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
    return recorder.uri;
  }, [recorder, native]);

  const start = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const permission = await native.requestRecordingPermissionsAsync();
      if (!permission.granted) { callbacks.current.onError(MICROPHONE_DENIED); return; }
      await native.setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setLevels(new Array<number>(BARS).fill(0));
      setState('recording');
    } catch {
      callbacks.current.onError('Não foi possível acessar o microfone.');
    } finally {
      busy.current = false;
    }
  }, [recorder, native]);

  const cancel = useCallback(() => {
    setState('idle');
    void stopRecorder().then(uri => { if (uri) try { new File(uri).delete(); } catch { /* Left to the cache. */ } });
  }, [stopRecorder]);

  const finish = useCallback(() => {
    setState('transcribing');
    void (async () => {
      let uri: string | null = null;
      let sent = false;
      try {
        uri = await stopRecorder();
        if (!uri || !new File(uri).exists || new File(uri).size === 0) throw new ApiRequestError(0, 'A gravação ficou vazia. Tente de novo.');
        const id = await callbacks.current.conversationId();
        sent = true;
        callbacks.current.onText(await transcribeRecording(id, uri));
      } catch (cause) {
        callbacks.current.onError(cause instanceof ApiRequestError ? cause.message : TRANSCRIPTION_FAILED);
      } finally {
        // transcribeRecording deletes the file itself; a failure before it leaves the file here.
        if (uri && !sent) try { new File(uri).delete(); } catch { /* Left to the cache. */ }
        setState('idle');
      }
    })();
  }, [stopRecorder]);

  useEffect(() => { if (state === 'recording' && seconds >= MAX_SECONDS) finish(); }, [state, seconds, finish]);

  // Leaving the conversation mid-recording drops the audio and frees the microphone.
  const recording = useRef(false);
  useEffect(() => { recording.current = state === 'recording'; }, [state]);
  useEffect(() => () => {
    if (!recording.current) return;
    try { void recorder.stop().catch(() => undefined); } catch { /* Released with the screen. */ }
  }, [recorder]);

  return { state, seconds, levels, start, finish, cancel };
}

/** The recorder, or null in a build without the audio module. The build never changes while the app runs. */
export const useVoiceRecorder: (options: Options) => VoiceRecorder | null = audio ? useAudioRecorder : useNoRecorder;

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
