"use client";

import { useEffect, useState, type RefObject } from "react";
import { loadGsap, useNearViewport } from "@/components/landing/use-gsap-when-near";

type Gsap = Awaited<ReturnType<typeof loadGsap>>;

/** True while the person allows motion; false on the server and under reduced motion. */
export function useMotionAllowed() {
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: no-preference)");
    const sync = () => setAllowed(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  return allowed;
}

/** True on a computer-sized screen (1024px and up). */
export function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const sync = () => setWide(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  return wide;
}

/**
 * Runs a GSAP scene for `target` once it comes near the screen and while motion is allowed: `setup`
 * builds its tweens and ScrollTriggers inside a context scoped to the element, reverted on cleanup.
 */
export function useScene(
  target: RefObject<HTMLElement | null>,
  setup: (tools: Gsap, root: HTMLElement) => void,
  { enabled = true, deps = [] as unknown[] } = {},
) {
  const near = useNearViewport(target, "800px 0px");
  const motion = useMotionAllowed();
  useEffect(() => {
    const root = target.current;
    if (!near || !motion || !enabled || !root) return;
    let cancelled = false;
    let ctx: { revert(): void } | undefined;
    void loadGsap().then((tools) => {
      if (cancelled) return;
      ctx = tools.gsap.context(() => setup(tools, root), root);
      tools.ScrollTrigger.refresh();
    });
    return () => { cancelled = true; ctx?.revert(); };
    // `setup` is redefined each render; the scene rebuilds only when its inputs change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [near, motion, enabled, target, ...deps]);
  return motion;
}
