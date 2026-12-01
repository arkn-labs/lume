"use client";

import { useEffect, useState, type RefObject } from "react";

type GsapModule = typeof import("gsap")["default"];
type ScrollTriggerModule = typeof import("gsap/ScrollTrigger")["ScrollTrigger"];

let gsapPromise: Promise<{ gsap: GsapModule; ScrollTrigger: ScrollTriggerModule }> | null = null;

/** Lazily loads GSAP + ScrollTrigger once and registers the plugin. */
export function loadGsap() {
  gsapPromise ??= Promise.all([import("gsap"), import("gsap/ScrollTrigger")]).then(
    ([{ default: gsap }, { ScrollTrigger }]) => {
      gsap.registerPlugin(ScrollTrigger);
      return { gsap, ScrollTrigger };
    },
  );
  return gsapPromise;
}

/**
 * Becomes true once `target` approaches the viewport (within `rootMargin`).
 * Keeps GSAP and ScrollTrigger off the critical initial hydration path so the hero
 * stays interactive immediately on mobile without forced reflows during first load.
 */
export function useNearViewport(target: RefObject<Element | null>, rootMargin = "500px 0px") {
  const [near, setNear] = useState(
    () => typeof window !== "undefined" && typeof IntersectionObserver === "undefined",
  );

  useEffect(() => {
    if (near) return;
    const element = target.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [near, rootMargin, target]);

  return near;
}
