'use client';

import { CaretUpIcon } from '@/components/ui/icons';
import { LumeLogo } from '@/components/lume-logo';
import { useConversationList } from '@/components/lume/conversation-bridge';
import { Hint } from '@/components/ui/tooltip';
import type { PanelMode } from '@/lib/lume-workspace';
import { cn } from '@/lib/utils';
import type { LumeActivity } from './shell-context';

export type FloatingStatusPillProps = {
  panelMode: PanelMode;
  activity: LumeActivity;
  onToggleSig(): void;
  className?: string;
};

/**
 * Compact bottom-right floating glass pill on desktop showing live Justisia status.
 * Clicking toggles the Justisia chat panel; hidden in `focused` mode so it never obscures
 * the centered conversation composer.
 */
export function FloatingStatusPill({ panelMode, activity, onToggleSig, className }: FloatingStatusPillProps) {
  const { conversations } = useConversationList();

  if (panelMode === 'focused') return null;

  const panelOpen = panelMode !== 'collapsed';
  const count = conversations.length;
  const countLabel = count === 1 ? '1 conversa' : `${count} conversas`;

  const statusText =
    activity.state === 'working'
      ? 'Justisia trabalhando…'
      : activity.state === 'attention'
        ? 'Aguardando você'
        : 'Justisia';

  const ariaLabel = panelOpen
    ? `Ocultar a Justisia (${statusText})`
    : `Abrir a Justisia (${statusText}${activity.state === 'idle' && count > 0 ? `, ${countLabel}` : ''})`;

  return (
    <Hint label={panelOpen ? 'Ocultar a Justisia' : 'Abrir conversa com a Justisia'} side="top" align="end">
      <button
        type="button"
        onClick={onToggleSig}
        aria-label={ariaLabel}
        aria-pressed={panelOpen}
        aria-expanded={panelOpen}
        aria-controls="lume-panel"
        className={cn(
          'horizon-hud-pill fixed right-4 bottom-4 z-30 hidden items-center gap-2 rounded-full border border-border/80 bg-[var(--chrome-bg)] px-3 py-1.5 text-[12.5px] font-medium text-foreground shadow-[var(--shadow-float)] backdrop-blur-md outline-none transition-all duration-150 ease-(--ease) hover:border-border-strong hover:bg-[var(--chrome-hover)] focus-visible:ring-2 focus-visible:ring-ring md:inline-flex',
          activity.state === 'attention' && 'border-warning/45',
          activity.state === 'working' && 'border-brand/45',
          className,
        )}
      >
        {activity.state === 'working' ? (
          <span aria-hidden="true" className="relative flex size-2 shrink-0">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-brand opacity-75" />
            <span className="relative inline-flex size-2 rounded-full bg-brand" />
          </span>
        ) : activity.state === 'attention' ? (
          <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-warning" />
        ) : (
          <LumeLogo className="h-[14px] text-foreground/85" />
        )}

        <span className="whitespace-nowrap">{statusText}</span>

        {activity.state === 'idle' && count > 0 && (
          <span className="font-normal tabular-nums text-muted-foreground">· {countLabel}</span>
        )}

        <CaretUpIcon
          className={cn(
            'size-3.5 shrink-0 text-muted-foreground transition-transform duration-150 ease-(--ease)',
            panelOpen && 'rotate-180',
          )}
          aria-hidden="true"
        />
      </button>
    </Hint>
  );
}
