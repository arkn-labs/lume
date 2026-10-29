'use client';

import gsap from 'gsap';
import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { PanelMode } from '@/lib/lume-workspace';

// The conversation sits flush beside the sidebar, square-cornered; it rounds only while it folds.
const GAP = 0;
const DURATION = 0.5;

export type PanelMotionRefs = {
  row: RefObject<HTMLDivElement | null>;
  slot: RefObject<HTMLDivElement | null>;
  panel: RefObject<HTMLElement | null>;
  /** A side of a bar that follows the panel's width; the sidebar has none. */
  bar?: RefObject<HTMLDivElement | null>;
  toggle: RefObject<HTMLButtonElement | null>;
  /** The canvas beside the conversation, which gives way while the conversation unfolds beside it. */
  canvas?: RefObject<HTMLElement | null>;
};

/**
 * Collapsing folds the conversation into the Lume's button on the sidebar while the canvas widens
 * into its place; opening unfolds it from the button, alone in the centre or beside a document. CSS
 * already holds the state being entered, so the tween runs from the state being left and then hands
 * back to CSS. Only a computer's changes to and from `collapsed` move; a phone and reduced motion
 * switch at once.
 */
export function usePanelMotion(mode: PanelMode, mobile: boolean, refs: PanelMotionRefs) {
  const previous = useRef(mode);
  // The conversation's last width on screen, so folding it starts from what was there.
  const openWidth = useRef(0);
  useLayoutEffect(() => {
    const slot = refs.slot.current;
    if (!slot) return;
    const observer = new ResizeObserver(() => { if (!slot.style.width && slot.offsetWidth > 0) openWidth.current = slot.offsetWidth; });
    observer.observe(slot);
    return () => observer.disconnect();
  }, [refs]);
  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = mode;
    if (from === mode || mobile || (from !== 'collapsed' && mode !== 'collapsed')) return;
    const row = refs.row.current, slot = refs.slot.current, panel = refs.panel.current, bar = refs.bar?.current ?? null, toggle = refs.toggle.current;
    if (!row || !slot || !panel || !toggle || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const opening = mode !== 'collapsed';
    // Opening, CSS already lays the conversation out at its final width; folding, it was last seen at `openWidth`.
    const width = opening ? slot.offsetWidth : openWidth.current || row.clientWidth / 2;
    if (!width) return;
    // The bar's side as wide as the panel, and as narrow as its buttons.
    bar?.style.setProperty('width', 'auto');
    const narrow = bar?.offsetWidth ?? 0;
    bar?.style.removeProperty('width');
    const rowBox = row.getBoundingClientRect();
    const target = toggle.getBoundingClientRect();
    // A hidden button (the sidebar collapsed) has no box: the panel folds toward the row's top left corner.
    const origin = target.width ? `${target.left + target.width / 2 - rowBox.left - GAP}px ${target.top + target.height / 2 - rowBox.top}px` : '0px 0px';
    const open = { slot: { width, marginLeft: GAP, flex: '0 0 auto' }, panel: { scale: 1, autoAlpha: 1, borderRadius: 0 }, bar: { width } };
    const folded = { slot: { width: 0, marginLeft: 0, flex: '0 0 auto' }, panel: { scale: 0.04, autoAlpha: 0, borderRadius: 48 }, bar: { width: narrow } };
    const [start, end] = opening ? [folded, open] : [open, folded];
    const canvas = mode === 'floating' ? refs.canvas?.current ?? null : null;

    const context = gsap.context(() => {
      const tween = { duration: DURATION, ease: 'expo.out', overwrite: true };
      gsap.fromTo(slot, start.slot, { ...end.slot, ...tween, clearProps: 'width,marginLeft,flex' });
      // Beside a document, the canvas fills what the unfolding conversation leaves and ends at its own width.
      if (canvas) gsap.fromTo(canvas, { flex: '1 1 0%', width: 'auto' }, { flex: '1 1 0%', width: 'auto', ...tween, clearProps: 'flex,width' });
      if (bar) gsap.fromTo(bar, start.bar, { ...end.bar, ...tween, clearProps: 'width' });
      // The panel keeps its width while it folds, so its content scales instead of reflowing.
      gsap.fromTo(panel, { ...start.panel, width, transformOrigin: origin },
        { ...end.panel, ...tween, ease: opening ? 'expo.out' : 'power3.inOut', duration: opening ? DURATION : DURATION * 0.8, clearProps: 'all' });
    });
    return () => context.revert();
  }, [mode, mobile, refs]);
}
