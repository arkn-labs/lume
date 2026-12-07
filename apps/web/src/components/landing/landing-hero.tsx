"use client";

import { useEffect, useRef } from "react";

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
