'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { ArrowRightIcon, CircleNotchIcon, XIcon } from '@/components/ui/icons';
import { LumeLogo } from '@/components/lume-logo';
import { Button } from '@/components/ui/button';
import { onboardingPromptSnoozeKey } from '@/lib/onboarding-checklist';

type Props = {
  userId: string;
  officeId: string;
  sessionId: string | null;
  officeName: string;
  shouldShow: boolean;
};

function readSnoozedSession(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    try {
      return sessionStorage.getItem(key);
    } catch {
      return null;
    }
  }
}

function writeSnoozedSession(key: string, sessionId: string | null) {
  const token = sessionId || 'tab';
  try {
    if (sessionId) localStorage.setItem(key, token);
    else sessionStorage.setItem(key, token);
  } catch {
    // Private browsing or blocked storage: snooze remains in memory for this mount.
  }
}

/**
 * Login pop-up reminding already-registered offices that have not completed /app/onboarding yet
 * to personalize Justisia. Reappears on every new login (new Better Auth sessionId) unless the
 * user completes onboarding or explicitly clicks "Ignorar".
 */
export function OnboardingPromptPopup({ userId, officeId, sessionId, officeName, shouldShow }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [ignoring, setIgnoring] = useState(false);
  const snoozeKey = onboardingPromptSnoozeKey(userId, officeId);

  useEffect(() => {
    if (!shouldShow) return;
    const currentToken = sessionId || 'tab';
    if (readSnoozedSession(snoozeKey) === currentToken) return;
    const timer = window.setTimeout(() => setOpen(true), 250);
    return () => window.clearTimeout(timer);
  }, [shouldShow, sessionId, snoozeKey]);

  function handleSnoozeForSession() {
    writeSnoozedSession(snoozeKey, sessionId);
    setOpen(false);
  }

  function handleStartOnboarding() {
    setOpen(false);
    router.push('/app/onboarding');
  }

  async function handleIgnorePermanently() {
    setIgnoring(true);
    writeSnoozedSession(snoozeKey, sessionId);
    try {
      await fetch('/api/onboarding', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ wizardPromptIgnore: true }),
      });
    } catch {
      // Even if the request fails transiently, keep closed for this session.
    } finally {
      setIgnoring(false);
      setOpen(false);
    }
  }

  if (!shouldShow) return null;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => { if (!next && !ignoring) handleSnoozeForSession(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-overlay/30 backdrop-blur-[1px] dark:bg-overlay/55" />
        <DialogPrimitive.Content
          aria-describedby="onboarding-prompt-description"
          className="fixed top-1/2 left-1/2 z-[52] grid w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 rounded-2xl border border-line bg-popover p-6 text-popover-foreground shadow-[var(--shadow-float)] outline-none"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <LumeLogo className="size-4 text-foreground" />
              <span className="text-[12.5px] font-medium text-muted-foreground">Configuração inicial</span>
            </div>
            <button
              type="button"
              aria-label="Fechar lembrete por enquanto"
              disabled={ignoring}
              onClick={handleSnoozeForSession}
              className="-mr-1 -mt-1 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <XIcon className="size-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid gap-2">
            <DialogPrimitive.Title className="font-heading text-[22px] leading-[1.2] font-normal tracking-[-0.02em]">
              Personalize a Justisia para o seu escritório
            </DialogPrimitive.Title>
            <DialogPrimitive.Description id="onboarding-prompt-description" className="text-[14px] leading-relaxed text-muted-foreground">
              {officeName
                ? `Configure as áreas de atuação, o tom de redação, a logo ou timbrado e modelos de referência de ${officeName}. Leva menos de dois minutos e faz a Justisia escrever no padrão do seu escritório.`
                : 'Configure suas áreas de atuação, tom de redação, logo ou timbrado e modelos de referência. Leva menos de dois minutos e faz a Justisia escrever no padrão do seu escritório.'}
            </DialogPrimitive.Description>
          </div>

          <div className="flex flex-col gap-2 pt-1">
            <Button
              type="button"
              className="w-full rounded-full"
              disabled={ignoring}
              onClick={handleStartOnboarding}
            >
              Fazer configuração agora
              <ArrowRightIcon className="size-4" aria-hidden="true" />
            </Button>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={ignoring}
                onClick={handleSnoozeForSession}
              >
                Lembrar depois
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={ignoring}
                onClick={() => void handleIgnorePermanently()}
                className="text-muted-foreground"
              >
                {ignoring && <CircleNotchIcon className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                Ignorar
              </Button>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
