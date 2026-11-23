'use client';

import gsap from 'gsap';
import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { PanelMode } from '@/lib/lume-workspace';

const DURATION = 0.5;

export type PanelMotionRefs = {
  row: RefObject<HTMLDivElement | null>;
  slot: RefObject<HTMLDivElement | null>;
  panel: RefObject<HTMLElement | null>;
  bar?: RefObject<HTMLDivElement | null>;
  toggle: RefObject<HTMLButtonElement | null>;
  canvas?: RefObject<HTMLElement | null>;
};

/**
 * Collapsing folds the right-hand sheet into the Sig toggle on the top utility bar while the
 * workspace sheet widens into its place; opening unfolds it from that toggle. Moving between
 * `floating`, `split` and `focused` tweens the sheet's width in place. CSS already holds the
 * state being entered, so the tween runs from the state being left and then hands back to CSS.
 * Only a computer moves; a phone and reduced motion switch at once.
 */
export function usePanelMotion(mode: PanelMode, mobile: boolean, refs: PanelMotionRefs) {
  const previous = useRef(mode);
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
    if (from === mode || mobile) return;
    const row = refs.row.current, slot = refs.slot.current, panel = refs.panel.current, bar = refs.bar?.current ?? null, toggle = refs.toggle.current;
    if (!row || !slot || !panel || !toggle || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const involvesCollapsed = from === 'collapsed' || mode === 'collapsed';
    if (!involvesCollapsed) {
      const startWidth = openWidth.current || slot.offsetWidth;
      const endWidth = slot.offsetWidth;
      if (!startWidth || !endWidth || startWidth === endWidth) return;
      const context = gsap.context(() => {
        gsap.fromTo(slot, { width: startWidth, flex: '0 0 auto' }, { width: endWidth, flex: '0 0 auto', duration: DURATION, ease: 'expo.out', overwrite: true, clearProps: 'width,flex' });
        gsap.fromTo(panel, { borderRadius: 20 }, { borderRadius: 20, duration: DURATION, ease: 'expo.out', overwrite: true, clearProps: 'borderRadius' });
      });
      return () => context.revert();
    }

    const opening = mode !== 'collapsed';
    const width = opening ? slot.offsetWidth : openWidth.current || row.clientWidth / 2;
    if (!width) return;
    bar?.style.setProperty('width', 'auto');
    const narrow = bar?.offsetWidth ?? 0;
    bar?.style.removeProperty('width');
    const rowBox = row.getBoundingClientRect();
    const target = toggle.getBoundingClientRect();
    const origin = target.width ? `${target.left + target.width / 2 - rowBox.left}px ${target.top + target.height / 2 - rowBox.top}px` : `${rowBox.width}px 0px`;
    const open = { slot: { width, marginLeft: 0, flex: '0 0 auto' }, panel: { scale: 1, autoAlpha: 1, borderRadius: 20 }, bar: { width } };
    const folded = { slot: { width: 0, marginLeft: 0, flex: '0 0 auto' }, panel: { scale: 0.04, autoAlpha: 0, borderRadius: 48 }, bar: { width: narrow } };
    const [start, end] = opening ? [folded, open] : [open, folded];
    const canvas = mode === 'floating' || mode === 'split' ? refs.canvas?.current ?? null : null;

    const context = gsap.context(() => {
      const tween = { duration: DURATION, ease: 'expo.out', overwrite: true };
      gsap.fromTo(slot, start.slot, { ...end.slot, ...tween, clearProps: 'width,marginLeft,flex' });
      if (canvas) gsap.fromTo(canvas, { flex: '1 1 0%', width: 'auto' }, { flex: '1 1 0%', width: 'auto', ...tween, clearProps: 'flex,width' });
      if (bar) gsap.fromTo(bar, start.bar, { ...end.bar, ...tween, clearProps: 'width' });
      gsap.fromTo(panel, { ...start.panel, width, transformOrigin: origin },
        { ...end.panel, ...tween, ease: opening ? 'expo.out' : 'power3.inOut', duration: opening ? DURATION : DURATION * 0.8, clearProps: 'all' });
    });
    return () => context.revert();
  }, [mode, mobile, refs]);
}
