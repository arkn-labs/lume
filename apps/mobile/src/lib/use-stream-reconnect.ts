import type { UIMessage } from 'ai';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as Network from 'expo-network';
import type { StreamLink } from './chat-transport';
import { loadMessages } from './conversations';

/** A connection that keeps dropping gives up after this many reconnections in a row, as on the web. */
const MAX_RECONNECTS = 4;
const RECONNECT_STEP_MS = 500;
export const CONNECTION_LOST = 'A conexão com o Lume caiu. Verifique a internet e abra a conversa de novo para ver a resposta.';

/**
 * The stream dropped on the way: the turn goes on in the server, so the app reconnects instead of showing an
 * error. On Android, expo/fetch reports a cut connection as an Error with an empty message; the server's own
 * errors always carry a JSON body.
 */
export function isConnectionDrop(error: unknown) {
  if (!(error instanceof Error) || error.message.startsWith('{')) return false;
  return error instanceof TypeError || !error.message || /network|fetch|connection|terminated|stream|socket/i.test(error.message);
}

async function reachable() {
  if (AppState.currentState !== 'active') return false;
  const state = await Network.getNetworkStateAsync().catch(() => null);
  return state?.isInternetReachable !== false;
}

type Options = {
  conversationId: string;
  link: StreamLink;
  status: string;
  resumeStream: () => Promise<void>;
  setMessages: (messages: UIMessage[]) => void;
};

/**
 * Reconnects to a turn that is still running. The turn replays from its start over the partial answer; with
 * no turn running anymore, the stored conversation has the answer (or the server's error).
 * A phone suspends the app in the background, so a drop there waits for the app to be back and online.
 */
export function useStreamReconnect({ conversationId, link, status, resumeStream, setMessages }: Options) {
  const reconnects = useRef(0);
  const [lost, setLost] = useState(false);
  const cleanup = useRef<() => void>(() => undefined);
  // Bumped by each drop and on unmount, so a reachability check still pending from an older one does nothing.
  const generation = useRef(0);

  const reconnect = useCallback(async () => {
    link.reset();
    await resumeStream().catch(() => undefined);
    if (!link.noRunningTurn()) return;
    const stored = await loadMessages(conversationId).catch(() => null);
    if (stored) setMessages(stored);
  }, [conversationId, link, resumeStream, setMessages]);

  const dropped = useCallback(async () => {
    if (reconnects.current >= MAX_RECONNECTS) {
      setLost(true);
      return;
    }
    reconnects.current += 1;
    cleanup.current();
    const run = ++generation.current;
    const online = await reachable();
    if (run !== generation.current) return;
    if (online) {
      const timer = setTimeout(() => void reconnect(), RECONNECT_STEP_MS * reconnects.current);
      cleanup.current = () => clearTimeout(timer);
      return;
    }
    const retry = async () => {
      if (!(await reachable()) || run !== generation.current) return;
      cleanup.current();
      void reconnect();
    };
    const appState = AppState.addEventListener('change', () => void retry());
    const network = Network.addNetworkStateListener(() => void retry());
    cleanup.current = () => {
      appState.remove();
      network.remove();
      cleanup.current = () => undefined;
    };
  }, [reconnect]);

  useEffect(() => () => {
    generation.current += 1;
    cleanup.current();
  }, []);
  useEffect(() => {
    if (status !== 'streaming' && status !== 'ready') return;
    reconnects.current = 0;
    setLost(false);
  }, [status]);

  return { dropped, lost };
}
