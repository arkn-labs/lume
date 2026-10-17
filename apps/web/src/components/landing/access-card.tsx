"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent } from "react";
import { CircleAlert, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { TurnstileWidget } from "@/components/turnstile-widget";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import type { AccessMode } from "@/lib/access-paths";
import { authErrorMessage, signInSchema, signUpSchema } from "@/lib/auth-validation";
import { LEGAL_VERSION } from "@/lib/legal-version";
import { cn } from "@/lib/utils";

const modes: { mode: AccessMode; label: string }[] = [{ mode: "criar", label: "Criar conta" }, { mode: "entrar", label: "Entrar" }];
const fieldClass = "h-11 rounded-full bg-card px-4 text-[15px] md:text-[15px]";
const legalLink = "underline underline-offset-4 transition-colors hover:text-foreground";
const noop = () => () => {};

export type AccessCardProps = {
  /** The id of the section that holds the card; links to `#anchor` with `data-access` switch its mode. */
  anchor: string;
  /** Keeps field ids unique when the page holds two cards. The hero's card has none, so its fields stay `#email` and `#password`. */
  fieldPrefix?: string;
  initialMode: AccessMode;
  invite?: string;
  messageClaim?: string;
  signedIn: boolean;
  /** The Turnstile site key, when sign-up asks for a human check. */
  challengeKey?: string;
  className?: string;
};

/**
 * The office's access, on the landing: "Criar conta" and "Entrar" as tabs over the e-mail and
 * "Continuar", which opens the rest of the chosen mode. The tab decides the mode, so the address is
 * never looked up before the form is sent and the card does not reveal who has an account.
 */
export function AccessCard({ anchor, fieldPrefix = "", initialMode, invite, messageClaim, signedIn, challengeKey, className }: AccessCardProps) {
  const router = useRouter();
  const [mode, setMode] = useState(initialMode);
  const [step, setStep] = useState<"email" | "details">("email");
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [challengeToken, setChallengeToken] = useState("");
  const [challengeReset, setChallengeReset] = useState(0);
  const email = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  // Until React runs, a submit would send the fields in the address; the form waits for it.
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  const isSignUp = mode === "criar";
  const challenge = isSignUp && challengeKey ? challengeKey : undefined;
  const id = (name: string) => `${fieldPrefix}${name}`;
  const destination = invite ? `/invite/${encodeURIComponent(invite)}` : messageClaim ? `/messages/claim/${encodeURIComponent(messageClaim)}` : "/app";

  // "Entrar" and "Criar conta" elsewhere on the page point here and pick the mode.
  useEffect(() => {
    function pick(event: MouseEvent) {
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[data-access]") : null;
      if (!link || link.hash !== `#${anchor}`) return;
      setMode(link.dataset.access === "entrar" ? "entrar" : "criar");
      setError("");
      setFieldErrors({});
      setSentTo(null);
      requestAnimationFrame(() => email.current?.focus({ preventScroll: true }));
    }
    document.addEventListener("click", pick);
    return () => document.removeEventListener("click", pick);
  }, [anchor]);

  function choose(next: AccessMode) {
    setMode(next);
    setError("");
    setFieldErrors({});
    setSentTo(null);
  }

  function onTabKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === "Home" ? "criar" : event.key === "End" ? "entrar" : mode === "criar" ? "entrar" : "criar";
    choose(next);
    document.getElementById(id(`tab-${next}`))?.focus();
  }

  function invalid(errors: Record<string, string>) {
    setFieldErrors(errors);
    const input = form.current?.elements.namedItem(Object.keys(errors)[0]);
    if (input instanceof HTMLElement) input.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    setFieldErrors({});
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (step === "email") {
      const parsed = signInSchema.shape.email.safeParse(values.email);
      if (!parsed.success) return invalid({ email: parsed.error.issues[0]?.message ?? "Informe um e-mail válido." });
      setStep("details");
      // The next field appears with this render; focus it once it exists.
      requestAnimationFrame(() => (form.current?.elements.namedItem(isSignUp ? "name" : "password") as HTMLElement | null)?.focus());
      return;
    }
    const parsed = (isSignUp ? signUpSchema : signInSchema).safeParse(values);
    if (!parsed.success) {
      const errors: Record<string, string> = {};
      parsed.error.issues.forEach((issue) => { errors[String(issue.path[0])] ??= issue.message; });
      return invalid(errors);
    }
    if (isSignUp && values.password !== values.confirmPassword) return invalid({ confirmPassword: "As senhas precisam ser iguais." });
    if (isSignUp && values.acceptTerms !== "on") return invalid({ acceptTerms: "Para criar a conta, aceite os Termos de uso e a Política de privacidade." });
    if (challenge && !challengeToken) {
      setError("Aguarde a verificação de segurança terminar e tente de novo.");
      return;
    }
    setPending(true);
    try {
      // The confirmation link sent by e-mail returns to the same place the form would have.
      // The ticked version travels with the sign-up; the server records it with the new account.
      const signUp = () => ({ ...signUpSchema.parse(values), callbackURL: destination, acceptedLegalVersion: LEGAL_VERSION });
      const result = isSignUp
        ? await authClient.signUp.email(signUp(), challenge ? { headers: { "x-captcha-response": challengeToken } } : undefined)
        : await authClient.signIn.email({ ...signInSchema.parse(values), callbackURL: destination });
      if (result.error) {
        // A Turnstile token is good for one attempt.
        if (challenge) setChallengeReset(value => value + 1);
        setError(result.error.status === 429 ? authErrorMessage("TOO_MANY_REQUESTS") : authErrorMessage(result.error.code));
        setPending(false);
        return;
      }
      // Where e-mail confirmation is required, sign-up creates the account without a session.
      if (isSignUp && !result.data?.token) {
        setSentTo(String(values.email));
        setPending(false);
        return;
      }
      router.replace(destination);
      router.refresh();
    } catch {
      setError("Não foi possível conectar. Confira sua conexão e tente novamente.");
      setPending(false);
    }
  }

  function fieldError(name: string) {
    return fieldErrors[name] ? <p className="px-4 text-destructive text-xs" id={id(`${name}-error`)}>{fieldErrors[name]}</p> : null;
  }

  function field(name: string) {
    return { id: id(name), name, className: fieldClass, "aria-invalid": !!fieldErrors[name], "aria-describedby": fieldErrors[name] ? id(`${name}-error`) : undefined };
  }

  const context = invite ? "Use o e-mail que recebeu o convite." : messageClaim ? "Use o e-mail que recebeu a mensagem." : null;
  const frame = cn("glass w-full max-w-[400px] rounded-[28px] p-5 sm:p-6", className);

  if (signedIn) {
    return (
      <div className={frame}>
        <p className="text-center text-[16px] leading-relaxed">Você já está conectado ao Lume.</p>
        <Button asChild className="mt-4 h-11 w-full rounded-full text-[15px]"><Link prefetch={false} href={destination}>Abrir o Lume</Link></Button>
      </div>
    );
  }

  if (sentTo) {
    return (
      <div className={cn(frame, "grid gap-4 text-[15px] leading-relaxed")} role="status">
        <p className="text-[19px] leading-snug tracking-[-0.015em]">Confira seu e-mail</p>
        <p>Enviamos um link de confirmação para <strong className="break-all font-medium">{sentTo}</strong>. Abra o link em até 24 horas para entrar no Lume.</p>
        <p className="text-sm text-muted-foreground">Se a mensagem não chegar em alguns minutos, confira a caixa de spam. Se você tentar entrar antes de confirmar, enviamos um novo link.</p>
        <Button type="button" className="mt-1 h-11 w-full rounded-full text-[15px]" onClick={() => { choose("entrar"); setStep("details"); }}>Ir para o acesso</Button>
      </div>
    );
  }

  return (
    <div className={frame}>
      <div role="tablist" aria-label="Acesso ao Lume" className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1">
        {modes.map(({ mode: value, label }) => (
          <button key={value} type="button" role="tab" id={id(`tab-${value}`)} aria-selected={mode === value} aria-controls={id("access-form")} tabIndex={mode === value ? 0 : -1}
            onClick={() => choose(value)} onKeyDown={onTabKey}
            className={cn("h-9 rounded-full text-[14.5px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
              mode === value ? "bg-card text-foreground shadow-[0_1px_2px_var(--border-strong)]" : "text-muted-foreground hover:text-foreground")}>{label}</button>
        ))}
      </div>
      {context && <p className="mt-4 text-center text-[14.5px] text-muted-foreground">{context}</p>}
      <form ref={form} id={id("access-form")} role="tabpanel" aria-labelledby={id(`tab-${mode}`)} onSubmit={submit} noValidate aria-busy={pending} className="mt-4">
        <fieldset disabled={pending || !hydrated} className="flex min-w-0 flex-col gap-3.5">
          {step === "details" && isSignUp && <>
            <div className="grid gap-1.5">
              <Label htmlFor={id("name")} className="px-4 text-[13.5px] font-normal text-muted-foreground">Nome completo</Label>
              <Input {...field("name")} autoComplete="name" placeholder="Seu nome completo" required maxLength={120} />
              {fieldError("name")}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={id("officeName")} className="px-4 text-[13.5px] font-normal text-muted-foreground">Nome do escritório</Label>
              <Input {...field("officeName")} autoComplete="organization" placeholder="Seu escritório" required maxLength={160} />
              {fieldError("officeName")}
            </div>
          </>}
          <div className="grid gap-1.5">
            <Label htmlFor={id("email")} className="px-4 text-[13.5px] font-normal text-muted-foreground">E-mail</Label>
            <Input ref={email} {...field("email")} type="email" autoComplete="email" placeholder="voce@escritorio.com.br" required />
            {fieldError("email")}
          </div>
          {step === "details" && <>
            <div className="grid gap-1.5">
              <Label htmlFor={id("password")} className="px-4 text-[13.5px] font-normal text-muted-foreground">Senha</Label>
              <div className="relative">
                <Input {...field("password")} type={showPassword ? "text" : "password"} autoComplete={isSignUp ? "new-password" : "current-password"} placeholder={isSignUp ? "Pelo menos 8 caracteres" : "Sua senha"} required maxLength={128} className={cn(fieldClass, "pr-12")} />
                <Button type="button" variant="ghost" size="icon" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"} aria-pressed={showPassword}
                  className="absolute inset-y-1 right-1.5 h-auto rounded-full text-muted-foreground hover:bg-transparent hover:text-foreground">
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </Button>
              </div>
              {fieldError("password")}
            </div>
            {isSignUp && <>
              <div className="grid gap-1.5">
                <Label htmlFor={id("confirmPassword")} className="px-4 text-[13.5px] font-normal text-muted-foreground">Confirmar senha</Label>
                <Input {...field("confirmPassword")} type={showPassword ? "text" : "password"} autoComplete="new-password" placeholder="Repita sua senha" required maxLength={128} />
                {fieldError("confirmPassword")}
              </div>
              <div className="grid gap-1.5">
                <label className="flex min-h-11 cursor-pointer items-start gap-3 px-1 text-sm leading-relaxed">
                  <input id={id("acceptTerms")} name="acceptTerms" type="checkbox" className="mt-1 size-4 shrink-0 accent-foreground"
                    aria-invalid={!!fieldErrors.acceptTerms} aria-describedby={fieldErrors.acceptTerms ? id("acceptTerms-error") : undefined} />
                  <span>Li e aceito os <Link prefetch={false} href="/termos-de-uso" target="_blank" rel="noopener noreferrer" className={legalLink}>Termos de uso<span className="sr-only"> (abre em nova aba)</span></Link>
                    {" e a "}<Link prefetch={false} href="/politica-privacidade" target="_blank" rel="noopener noreferrer" className={legalLink}>Política de privacidade<span className="sr-only"> (abre em nova aba)</span></Link>.</span>
                </label>
                {fieldError("acceptTerms")}
              </div>
              {challenge && <TurnstileWidget siteKey={challenge} action="sign-up" resetKey={challengeReset} onToken={setChallengeToken} onError={setError} />}
            </>}
          </>}
          {error && <p className="flex items-start gap-2 px-1 text-destructive text-sm" role="alert"><CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{error}</p>}
          <Button type="submit" className="mt-1 h-11 w-full gap-2 rounded-full text-[15px]">
            {pending && <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
            {step === "email" ? "Continuar" : pending ? (isSignUp ? "Criando conta…" : "Entrando…") : (isSignUp ? "Criar conta" : "Entrar")}
          </Button>
          {!isSignUp && <Link prefetch={false} href="/recover-password" className="-my-1 inline-flex min-h-11 items-center justify-center self-center px-4 text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">Esqueci minha senha</Link>}
        </fieldset>
      </form>
      {!(isSignUp && step === "details") && <p className="mt-4 px-2 text-center text-[13px] leading-relaxed text-muted-foreground">
        {"Consulte os "}
        <Link prefetch={false} href="/termos-de-uso" target="_blank" rel="noopener noreferrer" className={cn(legalLink, "text-foreground")}>Termos de uso<span className="sr-only"> (abre em nova aba)</span></Link>
        {" e a "}<Link prefetch={false} href="/politica-privacidade" target="_blank" rel="noopener noreferrer" className={cn(legalLink, "text-foreground")}>Política de privacidade<span className="sr-only"> (abre em nova aba)</span></Link>.
      </p>}
    </div>
  );
}
