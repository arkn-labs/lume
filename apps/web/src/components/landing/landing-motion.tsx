"use client";

import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const EASE = "cubic-bezier(.16, 1, .3, 1)";

/**
 * Sections marked `data-reveal` fade in and rise once as they enter the viewport. What is already on
 * screen when the page loads stays put, and under reduced motion nothing moves. A section that takes
 * the keyboard focus shows at once, so focus never lands on something invisible.
 */
export function LandingMotion() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const pending = new Set([...document.querySelectorAll<HTMLElement>("[data-reveal]")].filter(element => element.getBoundingClientRect().top > window.innerHeight));
    const show = (element: HTMLElement, animate: boolean) => {
      if (!pending.delete(element)) return;
      observer.unobserve(element);
      element.style.opacity = "";
      if (animate) element.animate([{ opacity: 0, transform: "translateY(16px)" }, { opacity: 1, transform: "none" }], { duration: 700, easing: EASE });
    };
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) show(entry.target as HTMLElement, true);
    }, { rootMargin: "0px 0px -8% 0px" });
    for (const element of pending) { element.style.opacity = "0"; observer.observe(element); }
    const onFocus = (event: FocusEvent) => {
      const section = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-reveal]") : null;
      if (section) show(section, false);
    };
    document.addEventListener("focusin", onFocus);
    return () => {
      observer.disconnect();
      document.removeEventListener("focusin", onFocus);
      for (const element of pending) element.style.opacity = "";
    };
  }, []);
  return null;
}

/**
 * The fixed header. It stays out of the way while the hero's sky (`#${watch}`) fills the top of the
 * screen, where the hero already carries the mark and the access, and slides in once it is passed.
 */
export function LandingHeader({ watch, children }: { watch: string; children: ReactNode }) {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const sky = document.getElementById(watch);
    if (!sky) return;
    const observer = new IntersectionObserver(([entry]) => setShown(!entry.isIntersecting && entry.boundingClientRect.top < 0), { rootMargin: "-64px 0px 0px 0px" });
    observer.observe(sky);
    return () => observer.disconnect();
  }, [watch]);

  return (
    <header data-shown={shown} inert={!shown}
      className={cn("fixed inset-x-0 top-0 z-40 bg-linear-to-b from-background via-background/85 to-transparent pt-[env(safe-area-inset-top)] transition-[translate,opacity] duration-500 ease-(--ease)",
        !shown && "-translate-y-full opacity-0")}>
      {children}
    </header>
  );
}
