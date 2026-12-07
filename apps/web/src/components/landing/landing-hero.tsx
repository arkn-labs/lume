"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { XIcon } from "@/components/ui/icons";
import { TRIAL_DAYS } from "@/lib/billing/plan-copy";
import { cn } from "@/lib/utils";

/**
 * The hero's film: clouds passing Lady Justice (public/media/themis-nuvens.mp4), cut at half speed,
 * silent and looping seamlessly. Under reduced motion it holds its first frame, the poster.
 * A computer gets the 1080p cut (2.2 MB); a phone or tablet, where the hero is a smaller frame, the
 * 720p one (0.9 MB). A browser that ignores `media` on <source> takes the first, as before.
 */
export function HeroVideo({ className }: { className?: string }) {
  const film = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = film.current;
    if (!video) return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      if (query.matches) { video.pause(); video.currentTime = 0; }
      else video.play().catch(() => undefined);
    };
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  return (
    <video ref={film} poster="/media/themis-nuvens.webp" autoPlay muted loop playsInline preload="metadata"
      disablePictureInPicture aria-hidden="true" tabIndex={-1} className={className}>
      <source src="/media/themis-nuvens.mp4" type="video/mp4" media="(min-width: 1024px)" />
      <source src="/media/themis-nuvens-720.mp4" type="video/mp4" />
    </video>
  );
}

/**
 * The presentation film (public/media/justisia-showreel-2026.mp4, silent), played at natural speed:
 * it plays while it is on screen and pauses when it leaves, with the browser's controls to pause or replay it. Under reduced motion it
 * waits on its poster until the person presses play.
 */
const SHOWREEL_RATE = 1;

export function ShowreelVideo({ className }: { className?: string }) {
  const film = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = film.current;
    if (!video) return;
    video.defaultPlaybackRate = SHOWREEL_RATE;
    video.playbackRate = SHOWREEL_RATE;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) video.play().catch(() => undefined);
      else video.pause();
    }, { threshold: 0.5 });
    observer.observe(video);
    return () => observer.disconnect();
  }, []);
  return (
    <video ref={film} src="/media/justisia-showreel-2026.mp4" poster="/media/justisia-showreel-2026.webp" muted loop playsInline controls preload="none"
      aria-label="Apresentação da Justisia, 30 segundos, sem som" className={className} />
  );
}

/** The dismissible line above the hero, in ink. */
export function LandingAnnouncement() {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  return (
    <div role="region" aria-label="Novidade" className="relative flex min-h-9 items-center justify-center border-b border-border bg-pane px-11 py-1.5 text-center text-[12.5px] text-muted-foreground">
      <p className="inline-flex items-center gap-2 text-balance">
        <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-brand" />
        <span>Beta aberto · <strong className="font-medium text-foreground">Justisia v0.1.0 com {TRIAL_DAYS} dias grátis para escritórios</strong></span>
      </p>
      <button type="button" onClick={() => setDismissed(true)} aria-label="Fechar aviso"
        className="absolute right-1.5 inline-flex size-9 items-center justify-center rounded-[6px] text-muted-foreground transition-colors duration-150 ease-(--ease) outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:right-2 md:size-7">
        <XIcon className="size-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * A glass pill floating under the top edge. It stays away while the hero's sky (`#${watch}`) fills the
 * top of the screen, where the hero already carries the mark and the access, and comes in once it is passed.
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
      className={cn("pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] transition-[translate,opacity] duration-500 ease-(--ease) motion-reduce:transition-none",
        !shown && "-translate-y-full opacity-0")}>
      <div className="horizon-hud-pill pointer-events-auto flex h-12 w-max items-center gap-1 rounded-[9px] py-1.5 pr-1.5 pl-2.5 shadow-[var(--shadow-float)]">{children}</div>
    </header>
  );
}
