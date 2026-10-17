"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * A short muted loop over its first frame. Only a screen at least `from` pixels wide loads the
 * video; until then, and under reduced motion, the first frame stands still. Decorative: the
 * caller hides it from assistive tech. `focus` is the point of the frame that stays in view when
 * the box crops it, as a CSS position.
 */
export function LoopingVideo({ src, poster, from = 1024, focus = "center", className }: { src: string; poster: string; from?: number; focus?: string; className?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [wide, setWide] = useState(false);

  useEffect(() => {
    const query = window.matchMedia(`(min-width: ${from}px)`);
    const update = () => setWide(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, [from]);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => { if (reduced.matches) element.pause(); else void element.play().catch(() => {}); };
    update();
    reduced.addEventListener("change", update);
    return () => reduced.removeEventListener("change", update);
  }, [wide]);

  return (
    <div className={cn("relative overflow-hidden bg-muted bg-cover", className)} style={{ backgroundImage: `url(${poster})`, backgroundPosition: focus }}>
      {wide && <video ref={video} src={src} poster={poster} muted loop playsInline preload="auto" tabIndex={-1} className="absolute inset-0 size-full object-cover" style={{ objectPosition: focus }} />}
    </div>
  );
}
