"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ComponentType } from "react";
import { Pause, Play } from "lucide-react";
import { AnnexesScreen, CitationsScreen, DeadlinesScreen, DraftScreen, InstallmentsScreen, ResearchScreen, WorkingBar } from "@/components/landing/landing-media";
import { cn } from "@/lib/utils";

/** Requests the Lume's own panel suggests, each beside the view it works in. */
const tasks: { request: string; Screen: ComponentType }[] = [
  { request: "Redija uma petição para este caso.", Screen: DraftScreen },
  { request: "Confira as citações deste documento.", Screen: CitationsScreen },
  { request: "Quais são os próximos prazos deste caso?", Screen: DeadlinesScreen },
  { request: "Divida este PDF em anexos para o PJe.", Screen: AnnexesScreen },
  { request: "Pesquise jurisprudência para este caso.", Screen: ResearchScreen },
  { request: "Quais parcelas estão atrasadas?", Screen: InstallmentsScreen },
];
const INTERVAL = 4500;

/** Where a card sits for its distance from the center: in front, turned to the sides, then out of view. */
function place(offset: number) {
  const side = Math.sign(offset);
  const distance = Math.min(Math.abs(offset), 3);
  const x = [0, 108, 200, 260][distance] * side;
  const z = [0, -120, -260, -380][distance];
  const turn = [0, 16, 24, 28][distance] * -side;
  return { transform: `translateX(${x}%) translateZ(${z}px) rotateY(${turn}deg)`, opacity: distance > 2 ? 0 : 1, zIndex: 10 - distance };
}

const reducedQuery = () => window.matchMedia("(prefers-reduced-motion: reduce)");
function subscribeReduced(change: () => void) {
  const query = reducedQuery();
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
}

/**
 * The Lume at work, as a carousel of views in perspective: the one in front carries the Lume's bar
 * and its request in a bubble. It advances on its own, and stops on hover, on focus, off screen, in a
 * hidden tab, with its button and under reduced motion. The views are placeholders (landing-media).
 */
export function TaskCarousel({ className }: { className?: string }) {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const [visible, setVisible] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const reduced = useSyncExternalStore(subscribeReduced, () => reducedQuery().matches, () => false);
  const running = !paused && !held && visible && !reduced;

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting && !document.hidden), { threshold: 0.25 });
    observer.observe(element);
    const onVisibility = () => { if (document.hidden) setVisible(false); else { observer.unobserve(element); observer.observe(element); } };
    document.addEventListener("visibilitychange", onVisibility);
    return () => { observer.disconnect(); document.removeEventListener("visibilitychange", onVisibility); };
  }, []);

  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => setActive(index => (index + 1) % tasks.length), INTERVAL);
    return () => window.clearTimeout(timer);
  }, [running, active]);

  return (
    <section aria-labelledby="carrossel-title" className={cn("relative", className)}>
      <h2 id="carrossel-title" className="sr-only">O Lume em ação</h2>
      <p className="sr-only">Pedidos que o painel do Lume sugere:</p>
      <ul className="sr-only">{tasks.map(({ request }) => <li key={request}>{request}</li>)}</ul>
      <div ref={stage} aria-hidden="true" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)}
        className="relative mx-auto h-[320px] overflow-hidden [perspective:1800px] sm:h-[400px] lg:h-[460px]">
        {tasks.map(({ request, Screen }, index) => {
          let offset = (index - active + tasks.length) % tasks.length;
          if (offset > tasks.length / 2) offset -= tasks.length;
          const front = offset === 0;
          return (
            <div key={request} style={place(offset)}
              className="absolute top-4 left-1/2 -ml-[min(39vw,240px)] aspect-[4/3] w-[min(78vw,480px)] transition-[transform,opacity] duration-[900ms] ease-(--ease) [transform-style:preserve-3d] motion-reduce:transition-none lg:-ml-[270px] lg:w-[540px]">
              <div className={cn("relative size-full rounded-[22px] shadow-(--shadow-float) transition-[filter] duration-[900ms]", !front && "saturate-[.85]")}>
                <Screen />
                {front && <div className="absolute right-3 bottom-3"><WorkingBar /></div>}
                {front && running && <span key={active} className="absolute bottom-0 left-4 right-4 h-0.5 origin-left animate-[carousel-progress_4500ms_linear_forwards] rounded-full bg-brand" />}
              </div>
            </div>
          );
        })}
      </div>
      <div className="relative z-20 -mt-6 flex flex-col items-center gap-4 px-5 sm:-mt-8">
        <p aria-hidden="true" className="glass max-w-[440px] rounded-[20px] px-5 py-3.5 text-center text-[17px] leading-snug sm:text-[19px]">{tasks[active].request}</p>
        <button type="button" onClick={() => setPaused(value => !value)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}
          aria-label={paused ? "Retomar a animação" : "Pausar a animação"} aria-pressed={paused} hidden={reduced}
          className="glass grid size-11 place-items-center rounded-full text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          {paused ? <Play className="size-4" aria-hidden="true" /> : <Pause className="size-4" aria-hidden="true" />}
        </button>
      </div>
    </section>
  );
}
