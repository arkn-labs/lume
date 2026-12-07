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
 * Opening or switching the docked right-side Justisia panel uses a short GPU-only right-to-left
 * settle so transitions feel crisp without layout jank.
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

    const animation = panel.animate(
      [
        { opacity: 0.85, transform: 'translate3d(16px, 0, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: DURATION, easing: EXPO_OUT },
    );

    return () => {
      animation.cancel();
    };
  }, [mode, mobile, refs]);
}
