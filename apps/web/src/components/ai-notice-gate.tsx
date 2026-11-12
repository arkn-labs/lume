"use client";

import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { AiDataNotice } from "@/components/legal-gate";

const acceptance = z.object({ accepted: z.object({ ai_notice: z.boolean() }) });

/**
 * For an action outside the chat that sends content to the AI providers, as "Delegar ao Lume": `cleared`
 * answers true once the person has accepted the AI notice, showing the chat's own notice first when they
 * have not, and false when they close it. The server refuses those actions without it. Render `dialog` once.
 */
export function useAiNoticeGate() {
  const [open, setOpen] = useState(false);
  const decision = useRef<((accepted: boolean) => void) | null>(null);
  useEffect(() => () => decision.current?.(false), []);

  async function cleared() {
    const response = await fetch("/api/legal/acceptance");
    if (!response.ok) throw new Error("Não foi possível continuar. Tente novamente.");
    if (acceptance.parse(await response.json()).accepted.ai_notice) return true;
    setOpen(true);
    decision.current?.(false);
    return new Promise<boolean>(resolve => { decision.current = resolve; });
  }
  function settle(accepted: boolean) {
    setOpen(false);
    decision.current?.(accepted);
    decision.current = null;
  }

  const dialog = (
    <Dialog open={open} onOpenChange={next => { if (!next) settle(false); }}>
      <DialogContent className="sm:max-w-xl" aria-describedby={undefined}>
        <DialogTitle className="sr-only">Aviso sobre o uso de inteligência artificial</DialogTitle>
        <AiDataNotice className="p-0 md:p-0" onAccepted={() => settle(true)} />
      </DialogContent>
    </Dialog>
  );
  return { cleared, dialog };
}
