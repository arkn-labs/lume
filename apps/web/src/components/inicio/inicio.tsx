'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';
import { CaseScopeControl } from '@/components/lume-panel/case-scope';
import { PermissionModeControl } from '@/components/lume-panel/permission-mode';
import { useCanvasActive } from '@/components/lume/canvas-host';
import { useConversationBridge, useConversationList } from '@/components/lume/conversation-bridge';
import { useLumeState } from '@/components/lume/workspace-context';
import { HorizonBackdrop } from '@/components/shell/horizon-backdrop';
import { CanvasMeta, useShell } from '@/components/shell/shell-context';
import { localDate } from '@/lib/calendar-days';
import type { ChatMention } from '@/lib/chat-mention-contract';
import type { Modalities } from '@/lib/ai-modalities';
import { ChatTextIcon, ColumnsIcon, SquaresFourIcon, type AppIcon } from '@/components/ui/icons';
import { cn } from '@/lib/utils';
import { readBentoLayoutSnapshot, serverBentoLayoutSnapshot, subscribeBentoLayout, writeBentoLayout, type InicioView } from './bento-layout';
import { firstName, greeting } from './drive-recents';
import { FirstSteps } from './first-steps';
import { HorizonBento } from './horizon-bento';
import { InicioComposer } from './inicio-composer';
import { newRequestSerial, serverNewRequestSerial, subscribeNewRequest } from './new-request';
import { dateLine, dayOf } from './today';
import { useNow } from './use-minute';

const VIEWS: { view: InicioView; label: string; icon: AppIcon }[] = [
  { view: 'compose', label: 'Só o pedido', icon: ChatTextIcon },
  { view: 'split', label: 'Pedido e painel', icon: ColumnsIcon },
  { view: 'cards', label: 'Só o painel', icon: SquaresFourIcon },
];
// A part that leaves folds to zero height while it slides away: the composer upward, the cards downward.
const fold = 'grid transition-[grid-template-rows,opacity,transform] duration-300 ease-(--ease) motion-reduce:transition-none';
// The negative margin gives back the room the clip takes from shadows and focus rings.
const foldInner = '-m-4 min-h-0 overflow-hidden p-4';

/** What shares Início: the composer alone, the composer over the cards, or the cards alone. */
function ViewSwitch({ view }: { view: InicioView }) {
  return (
    <div role="radiogroup" aria-label="O que mostrar no Início" className="mx-auto flex w-fit items-center gap-0.5 rounded-[9px] border border-control-edge bg-card/90 p-0.5">
      {VIEWS.map(({ view: option, label, icon: Icon }) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={view === option}
          aria-label={label}
          title={label}
          onClick={() => writeBentoLayout({ view: option })}
          className={cn(
            'grid size-7 place-items-center rounded-[7px] outline-none transition-colors duration-150 ease-(--ease) focus-visible:ring-2 focus-visible:ring-ring max-md:size-11',
            view === option ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-secondary',
          )}
        >
          <Icon className="size-4" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

/**
 * Início: full-bleed Horizon atmospheric hero with the Justisia composer and the
 * dashboard of cards beneath it. The person chooses which of the two shows, and arranges the cards.
 */
export function Inicio({
  name,
  serverGreeting,
  modalities,
}: {
  name: string;
  serverGreeting: string;
  modalities: Modalities;
}) {
  const now = useNow();
  const dayKey = now ? localDate(now) : null;
  const day = useMemo(() => (dayKey ? dayOf(new Date(`${dayKey}T12:00:00`)) : null), [dayKey]);
  const bridge = useConversationBridge();
  const shell = useShell();
  const { sources } = useLumeState();
  const active = useCanvasActive();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  // Re-reads the bridge when the panel's conversation mounts, which is when a held request leaves for it.
  useConversationList();
  const holding = Boolean(bridge?.holding());

  const requested = useSyncExternalStore(subscribeNewRequest, newRequestSerial, serverNewRequestSerial);
  const { view } = useSyncExternalStore(subscribeBentoLayout, readBentoLayoutSnapshot, serverBentoLayoutSnapshot);
  const composer = view !== 'cards';
  const cards = view !== 'compose';

  // The conversation opens docked on the right (`floating`) beside Início with the request in it,
  // while the new conversation is created behind it; a failure folds it back so the text and reason stay here.
  // Before the AI data notice is accepted, the panel shows the notice and keeps the request for its composer.
  async function send(text: string, mentions: ChatMention[], files: File[]) {
    setBusy(true);
    setFailure('');
    shell?.setPanelMode('floating');
    try {
      if (!(await bridge?.start({ text, mentions, files }, true))) {
        if (bridge?.holding()) return true;
        setFailure('Leia e aceite o aviso sobre os dados no painel da Justisia para começar.');
        return false;
      }
      return true;
    } catch (cause) {
      shell?.setPanel('collapsed');
      setFailure(cause instanceof Error ? cause.message : 'Não foi possível começar a conversa.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  const first = firstName(name);
  // Until the browser's hour is known, the server's guess shows; both usually agree, so nothing moves.
  const hello = `${now ? greeting(now) : serverGreeting}${first ? `, ${first}` : ''}`;
  const todayLabel = now ? dateLine(now) : null;

  return (
    <div className="relative min-h-full w-full">
      <CanvasMeta title="Início" subject={{ kind: 'office' }} />
      <HorizonBackdrop />

      <div className={cn('relative z-10 flex flex-col px-4 pb-16 transition-[padding] duration-300 ease-(--ease) motion-reduce:transition-none md:px-8', composer ? 'pt-24 md:pt-36' : 'pt-16 md:pt-20')}>
        <div className={cn(fold, composer ? 'grid-rows-[1fr]' : 'pointer-events-none grid-rows-[0fr] -translate-y-8 opacity-0')} inert={!composer}>
        <div className={foldInner}>
        <section aria-labelledby="inicio-headline" className="mx-auto flex w-full max-w-[680px] flex-col gap-5">
          <div className="flex flex-col items-center gap-1.5 text-center">
            <p className="text-xs font-medium text-white/85 drop-shadow-[0_1px_6px_rgba(10,32,68,0.45)] dark:text-foreground/75 dark:drop-shadow-none">
              {hello}
              {todayLabel ? <span className="text-white/70 dark:text-foreground/55"> · {todayLabel}</span> : null}
            </p>
            <h1
              id="inicio-headline"
              className="text-center text-[24px] leading-[1.15] font-medium tracking-[-0.025em] text-balance text-white drop-shadow-[0_1px_12px_rgba(10,32,68,0.48)] dark:text-foreground dark:drop-shadow-[0_1px_10px_rgba(0,0,0,0.45)] md:text-[30px]"
            >
              Em que a Justisia pode ajudar hoje?
            </h1>
          </div>

          <div className="flex flex-col gap-2">
            <InicioComposer
              caseId={sources.caseId}
              busy={busy}
              onSend={send}
              fresh={requested}
              active={active}
              modalities={modalities}
              footerLeft={
                <>
                  <CaseScopeControl />
                  <PermissionModeControl />
                </>
              }
            />
            {failure && (
              <p role="alert" className="px-1 text-[13px] text-destructive">
                {failure}
              </p>
            )}
            <p role="status" className="px-1 text-[13px] text-white/85 drop-shadow-[0_1px_6px_rgba(10,32,68,0.45)] empty:hidden dark:text-muted-foreground dark:drop-shadow-none">
              {holding ? 'Seu pedido está guardado no painel da Justisia. Leia o aviso sobre os dados e ele aparece lá, pronto para enviar.' : ''}
            </p>
          </div>
        </section>
        </div>
        </div>

        <div className={cn('transition-[margin] duration-300 ease-(--ease) motion-reduce:transition-none', composer ? 'my-8 md:my-10' : 'mb-6')}>
          <ViewSwitch view={view} />
        </div>

        <div className={cn(fold, cards ? 'grid-rows-[1fr]' : 'pointer-events-none grid-rows-[0fr] translate-y-10 opacity-0')} inert={!cards}>
        <div className={foldInner}>
        <div className="mx-auto flex w-full max-w-[1480px] flex-col gap-8">
          <div className="mx-auto w-full max-w-[720px] empty:hidden">
            <FirstSteps />
          </div>
          <HorizonBento day={day} now={now} />
        </div>
        </div>
        </div>
      </div>
    </div>
  );
}
