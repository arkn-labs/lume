'use client';

import { useEffect } from 'react';

/** How long the section keeps its place while what is above it finishes loading. */
const SETTLE_MS = 4000;
const TAKEOVER_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

/**
 * Perfil opened at a section (`/app/profile#profile-data`) shows that section. The browser does not
 * do it alone: the page arrives after the first load and scrolls inside the canvas, which puts a
 * view back at the top one frame after showing it. Sections above still grow as they load, so the
 * heading is brought back until the page settles or the person scrolls, taps or types.
 */
export function useSectionAnchor() {
  useEffect(() => {
    if (!/^#profile-[\w-]+$/.test(window.location.hash)) return;
    const heading = document.getElementById(window.location.hash.slice(1));
    const page = heading?.closest('section')?.parentElement;
    if (!heading || !page) return;
    let frame = 0;
    let timer = 0;
    const release = () => {
      observer.disconnect();
      window.clearTimeout(timer);
      TAKEOVER_EVENTS.forEach(type => window.removeEventListener(type, release));
    };
    // The observer reports the size once when it starts, which is the first scroll, and again each
    // time the page grows. The wait counts from the first frame drawn: a tab that loads in the
    // background draws none until it is shown.
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        heading.scrollIntoView({ block: 'start' });
        timer ||= window.setTimeout(release, SETTLE_MS);
      });
    });
    TAKEOVER_EVENTS.forEach(type => window.addEventListener(type, release, { passive: true }));
    observer.observe(page);
    return () => { cancelAnimationFrame(frame); release(); };
  }, []);
}
