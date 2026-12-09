"use client";

import { useState } from "react";
import { PlayIcon } from "@/components/ui/icons";

/**
 * The presentation film in a workspace card. The page ships only the poster: the video file is
 * requested when the person presses play, and then plays with sound and the browser's controls.
 */
export function FilmCard({ src, poster, posterSet, label }: { src: string; poster: string; posterSet?: string; label: string }) {
  const [playing, setPlaying] = useState(false);
  return (
    <div className="relative aspect-video overflow-hidden rounded-[14px] border border-border-strong bg-card shadow-(--shadow-float)">
      {playing ? (
        <video src={src} poster={poster} controls autoPlay playsInline preload="auto" aria-label={label} className="absolute inset-0 size-full bg-black" />
      ) : (
        <button type="button" onClick={() => setPlaying(true)} aria-label={`Assistir: ${label}`} className="group absolute inset-0 size-full cursor-pointer">
          {/* eslint-disable-next-line @next/next/no-img-element -- the hero's picture, sized by srcset */}
          <img src={poster} srcSet={posterSet} sizes="(min-width: 1240px) 1112px, 92vw" alt="" width={1920} height={1080} fetchPriority="high" decoding="async" className="absolute inset-0 size-full object-cover" />
          <span className="absolute inset-0 bg-[rgb(15_23_42/0.10)] transition-colors duration-150 ease-(--ease) group-hover:bg-[rgb(15_23_42/0.18)]" />
          <span className="absolute top-1/2 left-1/2 flex -translate-1/2 items-center gap-2.5 rounded-full bg-white py-2.5 pr-5 pl-4 text-[14.5px] font-medium whitespace-nowrap text-[#121A26] shadow-(--shadow-float)">
            <PlayIcon weight="fill" className="size-4" aria-hidden="true" />
            Assistir em 30 segundos
          </span>
        </button>
      )}
    </div>
  );
}
