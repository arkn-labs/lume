"use client";

import { SIGN_IN_PATH } from "@/lib/access-paths";
import Link from "next/link";
import { useRouter } from "@/components/lume/canvas-navigation";
import { useState, useTransition } from "react";
import { ArrowRightIcon, CircleNotchIcon, WarningCircleIcon } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { portalAuthClient } from "@/lib/portal-auth-client";
import type { LegalDocumentKind } from "@/lib/legal-acceptance";
import { sans } from "@/components/landing/fonts";
import { LumeLogo } from "@/components/lume-logo";
import { cn } from "@/lib/utils";

const ACCEPT_TIMEOUT_MS = 15_000;

async function accept(document: LegalDocumentKind) {
  const post = () => fetch("/api/legal/acceptance", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ document }),
    signal: AbortSignal.timeout(ACCEPT_TIMEOUT_MS),
  });
  const first = await post();
  // The platform answers a passing 503 now and then; the insert is idempotent, so one retry is safe.
  const response = first.status >= 500 ? await post() : first;
  if (!response.ok) throw new Error();
}

function useAcceptance(document: LegalDocumentKind, onAccepted?: () => void) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [error, setError] = useState("");
  async function submit() {
    setPending(true);
    setError("");
    try {
      await accept(document);
      onAccepted?.();
      startRefresh(() => router.refresh());
    } catch {
      setError("Não foi possível registrar. Confira sua conexão e tente novamente.");
    } finally {
      setPending(false);
    }
  }
  return { pending: pending || refreshing, error, submit };
}

const failure = (error: string) => error
  ? <p className="flex items-start gap-2 text-destructive text-sm" role="alert"><WarningCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{error}</p>
  : null;

/** Shown instead of the app until the person accepts the current Termos de uso and Política de privacidade. */
/** `portal` gates the client portal, whose session is its own: "Sair" ends that one. */
export function TermsGate({ updatedLabel, firstTime, signInHref = SIGN_IN_PATH, portal = false }: { version: string; updatedLabel: string; firstTime: boolean; signInHref?: string; portal?: boolean }) {
  const router = useRouter();
  const { pending, error, submit } = useAcceptance("terms");
  const [checked, setChecked] = useState(false);
  const [missing, setMissing] = useState(false);
  return (
    <main className={cn(sans.className, "landing-day grid min-h-dvh place-items-center bg-background px-5 py-10 text-foreground")}>
      <section aria-labelledby="terms-title" className="w-full max-w-[560px]">
        <LumeLogo className="mb-8 h-9" />
        <h1 id="terms-title" className="mb-6 text-[36px] leading-[1.05] font-normal tracking-[-0.03em] text-balance md:text-[48px]">{firstTime ? "Antes de continuar" : "Atualizamos os termos"}</h1>
        <div className="grid gap-4 text-[16px] leading-relaxed text-pretty">
          <p>{firstTime
            ? "Para usar a Signum, leia e aceite os Termos de uso e a Política de privacidade."
            : `Os Termos de uso e a Política de privacidade foram atualizados em ${updatedLabel}. Para continuar, leia e aceite a nova versão.`}</p>
          <p className="text-sm text-muted-foreground">
            <Link href="/termos-de-uso" target="_blank" rel="noopener noreferrer" className="text-foreground underline underline-offset-4">Termos de uso<span className="sr-only"> (abre em nova aba)</span></Link>
            {" · "}
            <Link href="/politica-privacidade" target="_blank" rel="noopener noreferrer" className="text-foreground underline underline-offset-4">Política de privacidade<span className="sr-only"> (abre em nova aba)</span></Link>
          </p>
          <div className="grid gap-1.5">
            <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
              <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-foreground" checked={checked}
                aria-invalid={missing} aria-describedby={missing ? "terms-missing" : undefined}
                onChange={event => { setChecked(event.target.checked); setMissing(false); }} />
              <span>Li e aceito os Termos de uso e a Política de privacidade.</span>
            </label>
            {missing && <p id="terms-missing" className="text-destructive text-xs">Marque a opção para continuar.</p>}
          </div>
          {failure(error)}
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <Button size="lg" className="min-w-56 justify-between text-[15px]" disabled={pending}
              onClick={() => { if (!checked) { setMissing(true); return; } void submit(); }}>
              {pending ? "Registrando…" : "Aceitar e continuar"}
              {pending ? <CircleNotchIcon className="size-4 animate-spin" aria-hidden="true" /> : <ArrowRightIcon className="size-4" aria-hidden="true" />}
            </Button>
            <Button variant="ghost" disabled={pending}
              onClick={async () => {
                // A failed sign-out still leaves the gate; the sign-in page sorts out the session.
                try { await (portal ? portalAuthClient : authClient).signOut(); } catch { /* the redirect below still runs */ }
                finally { router.replace(signInHref); router.refresh(); }
              }}>Sair</Button>
          </div>
        </div>
      </section>
    </main>
  );
}

/**
 * Shown in place of the chat until the person reads, once, how their content reaches the AI providers.
 * `onAccepted` is for the same notice ahead of an action elsewhere (see `useAiNoticeGate`).
 */
export function AiDataNotice({ onAccepted, className }: { onAccepted?: () => void; className?: string }) {
  return (
    <section aria-labelledby="ai-notice-title" className={cn("mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-5 py-10 md:px-8", className)}>
      <div>
        <h1 id="ai-notice-title" className="mb-5 text-[28px] leading-[1.15] font-normal tracking-[-0.025em] text-balance">Antes de usar a Signum</h1>
        <AiDataNoticeContent onAccepted={onAccepted} />
      </div>
    </section>
  );
}

export function AiDataNoticeContent({ triage = false, onAccepted }: { triage?: boolean; onAccepted?: () => void }) {
  const { pending, error, submit } = useAcceptance("ai_notice", onAccepted);
  return (
    <div className="grid min-w-0 gap-4 text-[15px] leading-relaxed text-pretty">
      <p>{triage
        ? "Quando a triagem usa inteligência artificial, o Sig pode enviar trechos autorizados das publicações ao provedor de IA."
        : "Para responder, o Sig envia a provedores de inteligência artificial, como OpenAI, Anthropic e Google, o que você escreve, os anexos e os trechos dos documentos consultados."}
        {" Esse conteúdo é processado como enviado, "}<strong className="font-medium">sem anonimização</strong>.</p>
      <p>Inclua somente os dados pessoais e as informações sigilosas necessários à tarefa. Antes de tratar dados de clientes ou de terceiros, considere o sigilo profissional e a base legal aplicável. Dados sensíveis, como informações de saúde ou de crianças e adolescentes, pedem cuidado redobrado.</p>
      <p>As respostas podem conter erros. Confira fatos, citações e fontes antes de usá-las em um caso.</p>
      <p className="text-sm text-muted-foreground">Mais detalhes na <Link href="/politica-privacidade#inteligencia-artificial" target="_blank" rel="noopener noreferrer" className="text-foreground underline underline-offset-4">Política de privacidade<span className="sr-only"> (abre em nova aba)</span></Link>.</p>
      {failure(error)}
      <Button type="button" size="lg" className="mt-2 w-fit min-w-48 justify-between" disabled={pending} onClick={() => void submit()}>
        {pending ? "Registrando…" : "Entendi"}
        {pending ? <CircleNotchIcon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <ArrowRightIcon className="size-4" aria-hidden="true" />}
      </Button>
    </div>
  );
}
