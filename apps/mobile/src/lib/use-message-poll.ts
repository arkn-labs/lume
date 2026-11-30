import { useEffect } from 'react';
import { useOnView } from './use-on-view';

/** As the web's Mensagens: read again every 8 s while the screen is on view and the app in front. */
const POLL_MS = 8_000;

/**
 * Runs `load` now and every 8 s while the screen is on view, one read at a time; leaving the screen or a new
 * `reloadKey` aborts the read in flight, so a late answer never lands on the wrong state.
 */
export function useMessagePoll(load: (signal: AbortSignal) => Promise<void>, reloadKey: string | number = 0) {
  const onView = useOnView();
  useEffect(() => {
    if (!onView) return;
    let active: AbortController | null = null;
    const run = () => {
      if (active) return;
      const controller = new AbortController();
      active = controller;
      // Each screen's load shows its own errors; an abort or anything that slips past is dropped, not left unhandled.
      void load(controller.signal).catch(() => undefined).finally(() => { if (active === controller) active = null; });
    };
    run();
    const timer = setInterval(run, POLL_MS);
    return () => { clearInterval(timer); active?.abort(); active = null; };
  }, [onView, load, reloadKey]);
}
