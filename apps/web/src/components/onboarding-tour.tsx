'use client';

import { createContext, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { usePathname, useRouter, useSearchParams } from '@/components/lume/canvas-navigation';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { QuestionIcon } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { tutorialNavigation } from '@/lib/navigation';
import { tutorialSteps, tutorialStorageKey, type TutorialAccess } from '@/lib/onboarding';
import { canonicalCanvasHref } from '@/lib/lume-workspace';
import { TRIAL_DAYS } from '@/lib/billing/plan-copy';

const TutorialContext = createContext<() => void>(() => {});
export function useTutorial() { return useContext(TutorialContext); }
type View = 'closed' | 'welcome' | 'tour';
type Placement = { card: CSSProperties; spotlight: CSSProperties | null };

/** Saves the tour's place on the account. The browser's copy goes once the account holds it; until then it is the fallback. */
function persistTour(storageKey: string, value: string) {
  try { localStorage.setItem(storageKey, value); } catch { /* Storage may be unavailable in a private browser. */ }
  void fetch('/api/onboarding', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tour: value }) })
    .then(response => { if (response.ok) localStorage.removeItem(storageKey); })
    .catch(() => { /* The choice still holds in this tab and in this browser's copy. */ });
}

export function TutorialTrigger({ onOpen, className = '' }: { onOpen?: () => void; className?: string }) {
  const open = useContext(TutorialContext);
  return <button type="button" aria-label="Tutorial da Justisia" data-tutorial="trigger" onClick={() => { onOpen?.(); open(); }}
    className={`flex min-h-11 w-full items-center gap-3 px-3 text-sm text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${className}`}>
    <QuestionIcon className="size-4 shrink-0" aria-hidden="true" /><span className="nav-label">Tutorial</span>
  </button>;
}

const trialDay = (value: string) => new Date(value).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });

/**
 * `savedStep`: the tour's place saved on the account, so leaving it in one browser holds in all of them.
 * `trialEndsAt`: set during the free trial, so the first access also presents the plan.
 */
export function OnboardingTour({ children, userId, officeId, savedStep, trialEndsAt, whatsappEnabled, adsEnabled, platformAdmin }: TutorialAccess & { children: ReactNode; userId: string; officeId: string; savedStep: string | null; trialEndsAt: string | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const steps = useMemo(() => tutorialSteps({ whatsappEnabled, adsEnabled, platformAdmin }), [whatsappEnabled, adsEnabled, platformAdmin]);
  const storageKey = tutorialStorageKey(userId, officeId);
  const saved = useRef(savedStep);
  const [view, setView] = useState<View>('closed');
  const [index, setIndex] = useState(0);
  const [placement, setPlacement] = useState<Placement>({ card: {}, spotlight: null });
  const card = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const manuallyOpened = useRef(false);
  const step = steps[index];
  const rawHref = `${pathname}${params.size ? `?${params}` : ''}`;
  // Compare canonical forms: the canvas sorts query keys and adds a transient navigation nonce.
  const currentHref = canonicalCanvasHref(rawHref) ?? rawHref;
  const ready = view === 'tour' && !!step && (canonicalCanvasHref(step.href) ?? step.href) === currentHref;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (manuallyOpened.current) return;
      // Before the account kept it, the place lived only in this browser: carry it over once.
      let legacy: string | null = null;
      if (saved.current === null) try { legacy = localStorage.getItem(storageKey); } catch { /* Storage may be unavailable in a private browser. */ }
      if (legacy !== null) {
        saved.current = legacy === 'completed' || steps.some(item => item.id === legacy) ? legacy : 'dismissed';
        persistTour(storageKey, saved.current);
      }
      setIndex(Math.max(0, steps.findIndex(item => item.id === saved.current)));
      // The full-page /app/onboarding wizard handles first-time entry; the spotlight tour opens manually via Tutorial.
      setView('closed');
    }, 0);
    return () => window.clearTimeout(timer);
  }, [storageKey, steps]);

  function save(value: string) {
    saved.current = value;
    persistTour(storageKey, value);
  }

  function close(completed = false) {
    // "Agora não" leaves the welcome. That choice stays in this browser: the welcome does not open by itself again.
    save(completed ? 'completed' : view === 'welcome' ? 'dismissed' : step?.id ?? 'dismissed');
    if (completed) setIndex(0);
    setView('closed');
  }

  function go(next: number) {
    const nextStep = steps[next];
    if (!nextStep) return;
    setIndex(next);
    save(nextStep.id);
    setView('tour');
    window.dispatchEvent(new CustomEvent('lume:tutorial-surface', { detail: nextStep.module === 'agents' ? 'chat' : 'canvas' }));
    if (currentHref !== (canonicalCanvasHref(nextStep.href) ?? nextStep.href)) router.push(nextStep.href, { scroll: true });
  }

  useEffect(() => {
    if (view !== 'tour' || !step) return;
    if (ready) window.dispatchEvent(new CustomEvent('lume:tutorial-surface', { detail: step.module === 'agents' ? 'chat' : 'canvas' }));
    let frame = 0;
    const measure = () => {
      const findVisible = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector))
        .find(element => { const box = element.getBoundingClientRect(); return box.width > 4 && box.height > 4 && box.bottom > 0 && box.top < innerHeight; });
      const visible = ready ? findVisible(step.target) ?? findVisible('[aria-label="Navegação"]') : undefined;
      const rect = visible?.getBoundingClientRect();
      const width = Math.min(380, innerWidth - 24);
      const height = card.current?.offsetHeight ?? 300;
      const mobile = innerWidth < 768;
      const top = mobile ? Math.max(12, innerHeight - height - 16) : rect && rect.bottom + height + 24 < innerHeight
        ? rect.bottom + 16 : Math.max(12, Math.min((rect?.top ?? 100) - height - 16, innerHeight - height - 12));
      const beside = !mobile && rect && rect.height > 200 && rect.right + width + 24 < innerWidth;
      const left = mobile ? 12 : beside ? rect.right + 16 : Math.max(12, Math.min(rect?.left ?? (innerWidth - width) / 2, innerWidth - width - 12));
      setPlacement({ card: { top, left, width }, spotlight: rect ? { top: Math.max(0, rect.top - 5), left: Math.max(0, rect.left - 5), width: Math.min(rect.width + 10, innerWidth), height: Math.min(rect.height + 10, innerHeight) } : null });
    };
    const queue = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
    queue();
    const observer = new MutationObserver(queue);
    const main = document.getElementById('main-content');
    if (main) observer.observe(main, { childList: true, subtree: true });
    const sizeObserver = new ResizeObserver(queue);
    if (card.current) sizeObserver.observe(card.current);
    window.addEventListener('resize', queue);
    window.addEventListener('scroll', queue, true);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); sizeObserver.disconnect(); window.removeEventListener('resize', queue); window.removeEventListener('scroll', queue, true); };
  }, [view, ready, step]);

  function open() {
    manuallyOpened.current = true;
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setIndex(Math.max(0, steps.findIndex(item => item.id === saved.current)));
    setView('welcome');
  }

  return <TutorialContext value={open}>
    {children}
    <DialogPrimitive.Root open={view !== 'closed'} onOpenChange={open => { if (!open) close(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className={`fixed inset-0 z-50 ${view === 'tour' && ready && placement.spotlight ? '' : 'bg-overlay/25 dark:bg-overlay/50'}`} />
        {view === 'tour' && ready && placement.spotlight && <div aria-hidden="true" data-tutorial="spotlight" className="pointer-events-none fixed z-[51] rounded-xl outline-2 outline-offset-2 outline-ring shadow-[0_0_0_9999px_color-mix(in_srgb,var(--overlay)_25%,transparent)] motion-safe:transition-[top,left,width,height] motion-safe:duration-300" style={placement.spotlight} />}
        <DialogPrimitive.Content ref={card} aria-describedby="tutorial-description" onInteractOutside={event => event.preventDefault()}
          onCloseAutoFocus={event => { event.preventDefault(); const target = opener.current?.isConnected && opener.current.getBoundingClientRect().width ? opener.current : document.getElementById('main-content'); target?.focus(); }}
          className={`fixed z-[52] grid rounded-xl max-h-[calc(100dvh-2rem)] gap-4 overflow-y-auto border border-line bg-popover p-5 text-popover-foreground shadow-[var(--shadow-float)] outline-none ${view === 'welcome' ? 'top-1/2 left-1/2 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2' : 'motion-safe:transition-[top,left] motion-safe:duration-300'}`}
          style={view === 'tour' ? placement.card : undefined}>
          <p className="text-[13px] text-muted-foreground" aria-live="polite">{view === 'welcome' ? 'Primeiros passos' : `${index + 1} de ${steps.length}`}</p>
          <DialogPrimitive.Title className="text-xl leading-[1.3] font-normal tracking-[-0.015em]">{view === 'welcome' ? 'Conheça a Justisia' : step?.title}</DialogPrimitive.Title>
          <DialogPrimitive.Description id="tutorial-description" className="text-sm leading-relaxed text-muted-foreground">
            {view === 'welcome' ? 'Um passeio pelas telas para você encontrar o que precisa. Avance no seu ritmo ou saia a qualquer momento. O tutorial não altera seus dados.' : step?.description}
          </DialogPrimitive.Description>
          {view === 'welcome' && trialEndsAt && (
            <div data-tutorial="plan" className="grid gap-1 rounded-lg bg-muted/60 px-3 py-2.5 text-sm">
              <p><span className="font-medium">Teste grátis de {TRIAL_DAYS} dias</span>, sem cartão, até {trialDay(trialEndsAt)}.</p>
              <p className="text-muted-foreground">Para continuar depois, assine o plano. <Link href="/app/billing" className="text-foreground underline underline-offset-4" onClick={() => close()}>Ver o plano</Link></p>
            </div>
          )}
          {view === 'tour' && !ready && <p role="status" className="text-sm">Abrindo a tela… <button type="button" className="underline" onClick={() => go(index)}>Tentar novamente</button></p>}
          {view === 'welcome' ? <div className="grid gap-2">
            <Button onClick={() => go(index)}>{index > 0 ? 'Continuar tutorial' : 'Começar tutorial'}</Button>
            {index > 0 && <Button variant="outline" onClick={() => go(0)}>Recomeçar</Button>}
            <Button asChild variant="outline"><Link href={tutorialNavigation.href} onClick={() => close()}>Ver vídeos por módulo</Link></Button>
            <Button variant="ghost" onClick={() => close()}>Agora não</Button>
          </div> : <>
            <div role="progressbar" aria-label="Progresso do tutorial" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={index + 1} className="h-0.5 bg-muted"><div className="h-full bg-brand" style={{ width: `${(index + 1) / steps.length * 100}%` }} /></div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button variant="ghost" className="px-2" onClick={() => close()}>Sair do tutorial</Button>
              <Button variant="outline" className="px-3" disabled={index === 0} onClick={() => go(index - 1)}>Voltar</Button>
              <Button className="px-3" disabled={!ready} onClick={() => index === steps.length - 1 ? close(true) : go(index + 1)}>{index === steps.length - 1 ? 'Concluir' : 'Próximo'}</Button>
            </div>
          </>}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  </TutorialContext>;
}
