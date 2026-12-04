'use client';

import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { PanelMode } from '@/lib/lume-workspace';

const DURATION = 500;
const EXPO_OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';
const POWER3_IN_OUT = 'cubic-bezier(0.645, 0.045, 0.355, 1)';

export type PanelMotionRefs = {
  row: RefObject<HTMLDivElement | null>;
  slot: RefObject<HTMLDivElement | null>;
  panel: RefObject<HTMLElement | null>;
  bar?: RefObject<HTMLDivElement | null>;
  toggle: RefObject<HTMLButtonElement | null>;
  canvas?: RefObject<HTMLElement | null>;
};

/**
 * Collapsing folds the right-hand sheet into the Justisia toggle on the top utility bar while the
 * workspace sheet widens into its place; opening unfolds it from that toggle. Moving between
 * `floating`, `split` and `focused` tweens the sheet's width in place. CSS already holds the
 * state being entered, so the tween runs from the state being left and then hands back to CSS.
 * Only a computer moves; a phone and reduced motion switch at once.
 */
export function usePanelMotion(mode: PanelMode, mobile: boolean, refs: PanelMotionRefs) {
  const previous = useRef(mode);
  const openWidth = useRef(0);
  const animating = useRef(false);
  useLayoutEffect(() => {
    const slot = refs.slot.current;
    if (!slot) return;
    const observer = new ResizeObserver(() => {
      if (!animating.current && !slot.style.width && slot.offsetWidth > 0) openWidth.current = slot.offsetWidth;
    });
    observer.observe(slot);
    return () => observer.disconnect();
  }, [refs]);
  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = mode;
    if (from === mode || mobile) return;
    const row = refs.row.current, slot = refs.slot.current, panel = refs.panel.current, bar = refs.bar?.current ?? null, toggle = refs.toggle.current;
    if (!row || !slot || !panel || !toggle || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (typeof slot.animate !== 'function' || typeof panel.animate !== 'function') return;

    const animations: Animation[] = [];
    const run = (target: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
      if (typeof target.animate === 'function') animations.push(target.animate(keyframes, options));
    };

    const involvesCollapsed = from === 'collapsed' || mode === 'collapsed';
    if (!involvesCollapsed) {
      const startWidth = openWidth.current || slot.offsetWidth;
      const endWidth = slot.offsetWidth;
      if (!startWidth || !endWidth || startWidth === endWidth) return;
      animating.current = true;
      run(slot, [{ width: `${startWidth}px`, flex: '0 0 auto' }, { width: `${endWidth}px`, flex: '0 0 auto' }], { duration: DURATION, easing: EXPO_OUT });
      run(panel, [{ borderRadius: '20px' }, { borderRadius: '20px' }], { duration: DURATION, easing: EXPO_OUT });
      void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => { animating.current = false; });
      return () => {
        animating.current = false;
        animations.forEach((animation) => animation.cancel());
      };
    }

    const opening = mode !== 'collapsed';
    const width = opening ? slot.offsetWidth : openWidth.current || row.clientWidth / 2;
    if (!width) return;
    bar?.style.setProperty('width', 'auto');
    const narrow = bar?.offsetWidth ?? 0;
    bar?.style.removeProperty('width');
    const rowBox = row.getBoundingClientRect();
    const target = toggle.getBoundingClientRect();
    const origin = target.width ? `${target.left + target.width / 2 - rowBox.left}px ${target.top + target.height / 2 - rowBox.top}px` : '0px 0px';
    const open = {
      slot: { width: `${width}px`, marginLeft: '0px', flex: '0 0 auto' },
      panel: { transform: 'scale(1)', opacity: 1, visibility: 'visible', borderRadius: '20px', width: `${width}px`, transformOrigin: origin },
      bar: { width: `${width}px` },
    };
    const folded = {
      slot: { width: '0px', marginLeft: '0px', flex: '0 0 auto' },
      panel: { transform: 'scale(0.04)', opacity: 0, visibility: 'visible', borderRadius: '48px', width: `${width}px`, transformOrigin: origin },
      bar: { width: `${narrow}px` },
    };
    const [start, end] = opening ? [folded, open] : [open, folded];
    const canvas = mode === 'floating' || mode === 'split' ? refs.canvas?.current ?? null : null;

    animating.current = true;
    const timing: KeyframeAnimationOptions = { duration: DURATION, easing: EXPO_OUT };
    run(slot, [start.slot, end.slot], timing);
    if (canvas) run(canvas, [{ flex: '1 1 0%', width: 'auto' }, { flex: '1 1 0%', width: 'auto' }], timing);
    if (bar) run(bar, [start.bar, end.bar], timing);
    run(panel, [start.panel, end.panel], {
      duration: opening ? DURATION : DURATION * 0.8,
      easing: opening ? EXPO_OUT : POWER3_IN_OUT,
    });
    void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => { animating.current = false; });
    return () => {
      animating.current = false;
      animations.forEach((animation) => animation.cancel());
    };
  }, [mode, mobile, refs]);
}
