"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { CircleNotchIcon, EyeIcon, EyeSlashIcon, WarningCircleIcon } from "@/components/ui/icons";
import { TurnstileWidget } from "@/components/turnstile-widget";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { APP_HOME_PATH } from "@/lib/access-paths";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage, signInSchema, signUpSchema } from "@/lib/auth-validation";
import { TRIAL_DAYS } from "@/lib/billing/plan-copy";
import { LEGAL_VERSION } from "@/lib/legal-version";
import { cn } from "@/lib/utils";

/** The access card in the landing's daylight language: a frosted paper glass panel with crop marks, square fields and an ink button. */
const look = {
  frame: "jx-crop w-full max-w-[460px] border border-[var(--jx-paper-line-strong)] bg-[rgb(255_255_255/0.88)] p-6 text-left text-foreground shadow-[0_24px_64px_-24px_rgb(14_20_32/0.22)] backdrop-blur-xl sm:p-7",
  field: "h-11 rounded-none border border-[var(--jx-paper-line-strong)] bg-[rgb(244_244_240/0.55)] px-3.5 text-[14.5px] text-foreground placeholder:text-subtle-foreground focus-visible:border-[var(--jx-sky-deep)] focus-visible:ring-[var(--jx-sky-deep)]/20 md:text-[14.5px]",
  label: "jx-label px-0.5 text-muted-foreground",
  muted: "text-muted-foreground",
  quiet: "text-muted-foreground hover:text-foreground",
  link: "underline underline-offset-4 transition-colors duration-150 ease-(--ease) hover:text-foreground",
  strong: "text-foreground",
  error: "font-medium text-destructive",
  chosen: "border border-[var(--jx-paper-line-strong)] bg-[rgb(244_244_240/0.7)]",
  reveal: "rounded-none text-muted-foreground hover:bg-accent hover:text-foreground",
  button: "h-11 rounded-none bg-[var(--jx-paper-ink)] text-[var(--jx-paper)] hover:bg-[#222B3B]",
};
const noop = () => () => {};
/** In the sign-up, the four fields pair up in two columns; everything else spans both. */
const wide = "sm:col-span-2";

/** The e-mail first; then the password when the address has an account, or the sign-up when it does not. */
type Step = "email" | "password" | "signup";

/** The card's title: "Entrar" while the address is the office's, "Criar conta" when it is not. */
const titleOf = (step: Step) => (step === "signup" ? "Criar conta" : "Entrar");

export type AccessCardProps = {
  /** The id of the section that holds the card; links to `#anchor` with `data-access` bring the person back to the e-mail. */
  anchor: string;
  /** Keeps field ids unique when the page holds two cards. The hero's card has none, so its fields stay `#email` and `#password`. */
  fieldPrefix?: string;
  invite?: string;
  messageClaim?: string;
  signedIn: boolean;
  /** The Turnstile site key, when sign-up asks for a human check. */
  challengeKey?: string;
  className?: string;
};

/**
 * The office's access, on the landing: one e-mail field and "Continuar". The server answers whether
 * the address has an account (behind the same rate limit as sign-in), and the card opens the
 * password or the sign-up form.
 */
export function AccessCard({ anchor, fieldPrefix = "", invite, messageClaim, signedIn, challengeKey, className }: AccessCardProps) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("email");
  const [address, setAddress] = useState("");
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
  const challenge = step === "signup" && challengeKey ? challengeKey : undefined;
  const id = (name: string) => `${fieldPrefix}${name}`;
  const destination = invite ? `/invite/${encodeURIComponent(invite)}` : messageClaim ? `/messages/claim/${encodeURIComponent(messageClaim)}` : APP_HOME_PATH;
  const title = titleOf(step);
  const frameRef = useRef<HTMLDivElement>(null);
  const previousStep = useRef<Step | null>(null);
  // The field to focus once its step has rendered and the fieldset is enabled again.
  const focusNext = useRef<string | null>(null);
  useEffect(() => {
    const name = focusNext.current;
    if (!name || pending) return;
    focusNext.current = null;
    (form.current?.elements.namedItem(name) as HTMLElement | null)?.focus();
  }, [step, pending]);

  // When the step changes, the fields of the new step come in one after another. Reduced motion shows the change at once; the first render has nothing to animate.
  useLayoutEffect(() => {
    const before = previousStep.current;
    previousStep.current = step;
    if (before === null || before === step) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const root = frameRef.current;
    if (!root) return;
    const items = root.querySelectorAll<HTMLElement>("[data-enter]");
    const animations: Animation[] = [];
    // Opacity, not visibility: the field that just appeared takes the focus while it comes in.
    items.forEach((item, index) => {
      if (typeof item.animate !== "function") return;
      animations.push(
        item.animate(
          [
            { opacity: 0, transform: "translateY(10px)" },
            { opacity: 1, transform: "translateY(0)" },
          ],
          {
            duration: 500,
            delay: index * 60,
            easing: "cubic-bezier(0.215, 0.61, 0.355, 1)",
            fill: "backwards",
          },
        ),
      );
    });
    return () => {
      animations.forEach((animation) => animation.cancel());
    };
  }, [step]);

  // "Entrar" and "Criar conta" elsewhere on the page point here and bring the person to the e-mail.
  useEffect(() => {
    function pick(event: MouseEvent) {
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[data-access]") : null;
      if (!link || link.hash !== `#${anchor}`) return;
      setStep("email");
      setError("");
      setFieldErrors({});
      setSentTo(null);
      requestAnimationFrame(() => email.current?.focus({ preventScroll: true }));
    }
    document.addEventListener("click", pick);
    return () => document.removeEventListener("click", pick);
  }, [anchor]);

  function restart() {
    setStep("email");
    setError("");
    setFieldErrors({});
    requestAnimationFrame(() => email.current?.focus());
  }

  function invalid(errors: Record<string, string>) {
    setFieldErrors(errors);
    const input = form.current?.elements.namedItem(Object.keys(errors)[0]);
    if (input instanceof HTMLElement) input.focus();
  }

  async function lookup(value: unknown) {
    const parsed = signInSchema.shape.email.safeParse(value);
    if (!parsed.success) return invalid({ email: parsed.error.issues[0]?.message ?? "Informe um e-mail válido." });
    setPending(true);
    try {
      const result = await authClient.$fetch<{ exists: boolean }>("/access/lookup", { method: "POST", body: { email: parsed.data } });
      if (result.error || !result.data) {
        setError(result.error?.status === 429 ? authErrorMessage("TOO_MANY_REQUESTS") : "Não foi possível continuar. Tente novamente.");
        return;
      }
      const next = result.data.exists ? "password" : "signup";
      setAddress(parsed.data);
      focusNext.current = next === "password" ? "password" : "name";
      setStep(next);
    } catch {
      setError("Não foi possível conectar. Confira sua conexão e tente novamente.");
    } finally {
      setPending(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    setFieldErrors({});
    if (step === "email") return lookup(new FormData(event.currentTarget).get("email"));
    const values: Record<string, unknown> = { ...Object.fromEntries(new FormData(event.currentTarget)), email: address };
    const isSignUp = step === "signup";
    const parsed = (isSignUp ? signUpSchema : signInSchema).safeParse(values);
    if (!parsed.success) {
      const errors: Record<string, string> = {};
      parsed.error.issues.forEach((issue) => { errors[String(issue.path[0])] ??= issue.message; });
      return invalid(errors);
    }
    if (isSignUp && values.password !== values.confirmPassword) return invalid({ confirmPassword: "As senhas precisam ser iguais." });
    if (isSignUp && values.acceptTerms !== "on") return invalid({ acceptTerms: "Para criar a conta, aceite os Termos de uso e a Política de privacidade." });
    if (challenge && !challengeToken) {
      setError("Aguarde a verificação de segurança terminar e tente novamente.");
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
        setSentTo(address);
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
    return fieldErrors[name] ? <p className={cn("px-4 text-xs", look.error)} id={id(`${name}-error`)}>{fieldErrors[name]}</p> : null;
  }

  function field(name: string) {
    return { id: id(name), name, className: look.field, "aria-invalid": !!fieldErrors[name], "aria-describedby": fieldErrors[name] ? id(`${name}-error`) : undefined };
  }

  const context = invite ? "Use o e-mail que recebeu o convite." : messageClaim ? "Use o e-mail que recebeu a mensagem." : null;
  const frame = cn(look.frame, className);

  if (signedIn) {
    return (
      <div className={frame}>
        <p className="text-center text-[16px] leading-relaxed">Sua sessão na Justisia já está aberta.</p>
        <Button asChild className={cn("mt-4 h-11 w-full text-[14.5px]", look.button)}><Link prefetch={false} href={destination}>Abrir a Justisia</Link></Button>
      </div>
    );
  }

  if (sentTo) {
    return (
      <div className={cn(frame, "grid gap-4 text-[15px] leading-relaxed")} role="status">
        <p className="text-[19px] leading-snug tracking-[-0.015em]">Confira seu e-mail</p>
        <p>Enviamos um link de confirmação para <strong className="break-all font-medium">{sentTo}</strong>. Abra o link em até 24 horas para entrar na Justisia.</p>
        <p className={cn("text-sm", look.muted)}>Se a mensagem não chegar em alguns minutos, confira a caixa de spam. Se você tentar entrar antes de confirmar, enviamos um novo link.</p>
        <Button type="button" className={cn("mt-1 h-11 w-full text-[14.5px]", look.button)} onClick={() => { setSentTo(null); setStep("password"); }}>Entrar</Button>
      </div>
    );
  }

  return (
    <div ref={frameRef} className={frame}>
      {context && <p className={cn("mb-4 text-center text-[14.5px]", look.muted)}>{context}</p>}
      {!context && step === "email" && (
        <p className="mb-4 text-[17px] leading-snug font-medium tracking-[-0.015em] text-foreground">
          Entre com seu e-mail
        </p>
      )}
      {!context && step === "signup" && (
        <p className="mb-3.5 text-[13.5px] leading-snug text-muted-foreground">
          Seu escritório começa com <span className="font-medium text-foreground">{TRIAL_DAYS} dias grátis</span>, sem cartão.
        </p>
      )}
      {/* The step still speaks to screen readers; the heading beside the card already says what the form is. */}
      <p aria-live="polite" className="sr-only">{title}</p>
      <form ref={form} id={id("access-form")} aria-label="Acesso à Justisia" onSubmit={submit} noValidate aria-busy={pending}>
        <fieldset disabled={pending || !hydrated} className={cn("flex min-w-0 flex-col gap-3.5", step === "signup" && "sm:grid sm:grid-cols-2 sm:gap-x-3")}>
          {step === "email" ? (
            <div className="grid gap-1.5">
              <Label htmlFor={id("email")} className={look.label}>E-mail</Label>
              <Input ref={email} {...field("email")} type="email" autoComplete="email" placeholder="voce@escritorio.com.br" required defaultValue={address} />
              {fieldError("email")}
            </div>
          ) : <>
            {/* The address the server answered for; changing it starts over. */}
            <div data-enter className={cn("flex min-h-11 items-center gap-2 px-3.5 text-[14px]", wide, look.chosen)}>
              <span className="min-w-0 flex-1 truncate" id={id("email-chosen")}>{address}</span>
              <button type="button" onClick={restart} className={cn("-mr-1.5 inline-flex min-h-8 shrink-0 items-center rounded-[6px] px-2 text-[13px] underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring", look.quiet)} aria-describedby={id("email-chosen")}>Alterar</button>
            </div>
            {/* Lets password managers pair the password with the address. */}
            <input type="email" name="username" autoComplete="username" value={address} readOnly hidden />
          </>}
          {step === "signup" && <>
            <div data-enter className="grid gap-1.5">
              <Label htmlFor={id("name")} className={look.label}>Nome completo</Label>
              <Input {...field("name")} autoComplete="name" placeholder="Seu nome completo" required maxLength={120} />
              {fieldError("name")}
            </div>
            <div data-enter className="grid gap-1.5">
              <Label htmlFor={id("officeName")} className={look.label}>Nome do escritório</Label>
              <Input {...field("officeName")} autoComplete="organization" placeholder="Seu escritório" required maxLength={160} />
              {fieldError("officeName")}
            </div>
          </>}
          {step !== "email" && (
            <div data-enter className="grid gap-1.5">
              <Label htmlFor={id("password")} className={look.label}>Senha</Label>
              <div className="relative">
                <Input {...field("password")} type={showPassword ? "text" : "password"} autoComplete={step === "signup" ? "new-password" : "current-password"} placeholder={step === "signup" ? "Pelo menos 8 caracteres" : "Sua senha"} required maxLength={128} className={cn(look.field, "pr-12")} />
                <Button type="button" variant="ghost" size="icon" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"} aria-pressed={showPassword}
                  className={cn("absolute inset-y-1 right-1.5 h-auto rounded-[6px]", look.reveal)}>
                  {showPassword ? <EyeSlashIcon className="size-4" /> : <EyeIcon className="size-4" />}
                </Button>
              </div>
              {fieldError("password")}
            </div>
          )}
          {step === "signup" && <>
            <div data-enter className="grid gap-1.5">
              <Label htmlFor={id("confirmPassword")} className={look.label}>Confirmar senha</Label>
              <Input {...field("confirmPassword")} type={showPassword ? "text" : "password"} autoComplete="new-password" placeholder="Repita sua senha" required maxLength={128} />
              {fieldError("confirmPassword")}
            </div>
            <div data-enter className={cn("grid gap-1.5", wide)}>
              <label className="flex min-h-11 cursor-pointer items-start gap-3 px-1 text-sm leading-relaxed">
                <input id={id("acceptTerms")} name="acceptTerms" type="checkbox" className="mt-1 size-4 shrink-0 accent-foreground"
                  aria-invalid={!!fieldErrors.acceptTerms} aria-describedby={fieldErrors.acceptTerms ? id("acceptTerms-error") : undefined} />
                <span>Li e aceito os <Link prefetch={false} href="/termos-de-uso" target="_blank" rel="noopener noreferrer" className={look.link}>Termos de uso<span className="sr-only"> (abre em nova aba)</span></Link>
                  {" e a "}<Link prefetch={false} href="/politica-privacidade" target="_blank" rel="noopener noreferrer" className={look.link}>Política de privacidade<span className="sr-only"> (abre em nova aba)</span></Link>.</span>
              </label>
              {fieldError("acceptTerms")}
            </div>
            {challenge && <div className={wide}><TurnstileWidget siteKey={challenge} action="sign-up" resetKey={challengeReset} onToken={setChallengeToken} onError={setError} /></div>}
          </>}
          {error && <p className={cn("flex items-start gap-2 px-1 text-sm", wide, look.error)} role="alert"><WarningCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{error}</p>}
          <Button type="submit" className={cn("mt-1 h-11 w-full gap-2 text-[14.5px] font-medium", wide, look.button)}>
            {pending && <CircleNotchIcon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
            {step === "email" ? "Continuar" : step === "signup" ? (pending ? "Criando conta…" : `Começar ${TRIAL_DAYS} dias grátis`) : (pending ? "Entrando…" : "Entrar")}
          </Button>
          {step === "password" && <Link prefetch={false} href="/recover-password" className={cn("-my-1 inline-flex min-h-11 items-center justify-center self-center px-4 text-sm underline underline-offset-4 transition-colors duration-150 ease-(--ease)", look.quiet)}>Esqueci minha senha</Link>}
        </fieldset>
      </form>
      {step !== "signup" && <p className={cn("mt-4 px-2 text-[13px] leading-relaxed", look.muted)}>
        {"Consulte os "}
        <Link prefetch={false} href="/termos-de-uso" target="_blank" rel="noopener noreferrer" className={cn(look.link, look.strong)}>Termos de uso<span className="sr-only"> (abre em nova aba)</span></Link>
        {" e a "}<Link prefetch={false} href="/politica-privacidade" target="_blank" rel="noopener noreferrer" className={cn(look.link, look.strong)}>Política de privacidade<span className="sr-only"> (abre em nova aba)</span></Link>.
      </p>}
    </div>
  );
}
