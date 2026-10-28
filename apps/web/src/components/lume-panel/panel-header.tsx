"use client";

import { ClockCounterClockwiseIcon, NotePencilIcon, SidebarSimpleIcon, StackIcon } from "@/components/ui/icons";
import { LumeLogo } from "@/components/lume-logo";
import { Hint } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const ghost = "grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-selected aria-expanded:text-foreground max-md:size-11";

/** `hint` says what the button does beyond its name; without one the tooltip is just the name. */
function HeaderButton({ label, hint, onClick, expanded, controls, className, children, buttonRef }: {
  buttonRef?: React.Ref<HTMLButtonElement>; label: string; hint?: string; onClick: () => void; expanded?: boolean; controls?: string; className?: string; children: React.ReactNode;
}) {
  return (
    <Hint label={hint ?? label} side="bottom">
      <button ref={buttonRef} type="button" aria-label={label} aria-expanded={expanded} aria-controls={controls} onClick={onClick} className={cn(ghost, className)}>{children}</button>
    </Hint>
  );
}

/**
 * The panel's header: the logo, still, and nothing beside it. What the Lume is doing shows in the
 * thread, the plan and the tabs. On a computer the last button folds the panel into the bar's Lume
 * button; on a phone the panel fills the screen and that button opens the canvas over it.
 */
export function PanelHeader({ historyOpen, onHistory, onNew, onCollapse, panelControls, historyRef }: {
  panelControls?: React.ReactNode;
  historyRef?: React.Ref<HTMLButtonElement>;
  historyOpen: boolean;
  onHistory: () => void;
  onNew: () => void;
  onCollapse?: () => void;
}) {
  return (
    <header className="lume-panel-header flex h-[52px] min-w-0 shrink-0 items-center gap-2 pr-2.5 pl-3.5 max-md:h-14 max-md:gap-1 max-md:border-b max-md:border-border max-md:pr-1.5 max-md:pl-4">
      <LumeLogo className="h-[22px] max-md:h-6" />
      <span className="flex-1" />
      <HeaderButton buttonRef={historyRef} label={historyOpen ? "Ocultar conversas" : "Mostrar conversas"} hint="Conversas anteriores: reabra uma ou apague as que não quer mais." onClick={onHistory} expanded={historyOpen} controls={historyOpen ? "agent-conversations" : undefined}><ClockCounterClockwiseIcon className="size-4" /></HeaderButton>
      <HeaderButton label="Nova conversa" hint="Começa do zero. A conversa atual continua no histórico." onClick={onNew}><NotePencilIcon className="size-4" /></HeaderButton>
      {panelControls}
      {onCollapse && <>
        <HeaderButton label="Recolher o Lume" hint="Recolhe o painel e dá o espaço todo ao canvas. A conversa continua. Atalho: Ctrl J." onClick={onCollapse} className="max-md:hidden"><SidebarSimpleIcon className="size-4" /></HeaderButton>
        <HeaderButton label="Abrir o canvas do escritório" onClick={onCollapse} className="md:hidden"><StackIcon className="size-5" /></HeaderButton>
      </>}
    </header>
  );
}
