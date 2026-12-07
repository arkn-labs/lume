'use client';

import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { PanelMode } from '@/lib/lume-workspace';

const DURATION = 180;
const EXPO_OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';

export type PanelMotionRefs = {
  row: RefObject<HTMLDivElement | null>;
  slot: RefObject<HTMLDivElement | null>;
  panel: RefObject<HTMLElement | null>;
  bar?: RefObject<HTMLDivElement | null>;
  toggle: RefObject<HTMLButtonElement | null>;
  canvas?: RefObject<HTMLElement | null>;
};

/**
 * Keeps opening and switching the Justisia panel crisp and compositor-only: instead of animating
 * layout width or scaling across the viewport on every frame, the panel enters with a short
 * GPU-composited slide and fade. Mobile and reduced-motion switch immediately.
 */
export function usePanelMotion(mode: PanelMode, mobile: boolean, refs: PanelMotionRefs) {
  const previous = useRef(mode);

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = mode;
    if (from === mode || mobile || mode === 'collapsed') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const panel = refs.panel.current;
    if (!panel || typeof panel.animate !== 'function') return;

    const entering = from === 'collapsed';
    const animation = panel.animate(
      entering
        ? [
            { opacity: 0, transform: 'translate3d(-12px, 0, 0)' },
            { opacity: 1, transform: 'translate3d(0, 0, 0)' },
          ]
        : [
            { opacity: 0.92 },
            { opacity: 1 },
          ],
      { duration: entering ? DURATION : 120, easing: EXPO_OUT },
    );

    return () => {
      animation.cancel();
    };
  }, [mode, mobile, refs]);
}
