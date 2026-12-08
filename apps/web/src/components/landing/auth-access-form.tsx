"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useSyncExternalStore, type FormEvent } from "react";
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

const noop = () => () => {};

const look = {
  field: "h-11 rounded-none border border-[var(--jx-paper-line-strong)] bg-[rgb(244_244_240/0.55)] px-3.5 text-[14.5px] text-foreground placeholder:text-subtle-foreground focus-visible:border-[var(--jx-sky-deep)] focus-visible:ring-[var(--jx-sky-deep)]/20 md:text-[14.5px]",
  label: "jx-label px-0.5 text-muted-foreground",
  error: "text-xs font-medium text-destructive",
  reveal: "rounded-none text-muted-foreground hover:bg-accent hover:text-foreground",
  button: "h-11 rounded-none bg-[var(--jx-paper-ink)] text-[var(--jx-paper)] hover:bg-[#222B3B]",
  link: "underline decoration-[var(--jx-paper-line-strong)] underline-offset-4 transition-colors duration-150 ease-(--ease) hover:text-foreground hover:decoration-foreground",
};

function safeReturnPath(raw?: string) {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return undefined;
  if (raw.startsWith("/sign-in") || raw.startsWith("/sign-up")) return undefined;
  return raw;
}

export type AuthAccessFormProps = {
  mode: "sign-in" | "sign-up";
  invite?: string;
  messageClaim?: string;
  returnTo?: string;
  challengeKey?: string;
};

/**
 * Direct sign-in and sign-up form for `/sign-in` and `/sign-up`, sharing the landing's Atelier
 * fields, Better Auth endpoints, legal version recording and Turnstile verification.
 */
export function AuthAccessForm({ mode, invite, messageClaim, returnTo, challengeKey }: AuthAccessFormProps) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [challengeToken, setChallengeToken] = useState("");
  const [challengeReset, setChallengeReset] = useState(0);
  const hydrated = useSyncExternalStore(noop, () => true, () => false);

  const isSignUp = mode === "sign-up";
  const challenge = isSignUp && challengeKey ? challengeKey : undefined;
  const destination = invite
    ? `/invite/${encodeURIComponent(invite)}`
    : messageClaim
      ? `/messages/claim/${encodeURIComponent(messageClaim)}`
      : (safeReturnPath(returnTo) ?? APP_HOME_PATH);

  function invalid(errors: Record<string, string>) {
    setFieldErrors(errors);
    const input = formRef.current?.elements.namedItem(Object.keys(errors)[0]);
    if (input instanceof HTMLElement) input.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    setFieldErrors({});
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const parsed = (isSignUp ? signUpSchema : signInSchema).safeParse(values);
    if (!parsed.success) {
      const errors: Record<string, string> = {};
      parsed.error.issues.forEach((issue) => { errors[String(issue.path[0])] ??= issue.message; });
      return invalid(errors);
    }
    if (isSignUp && values.password !== values.confirmPassword) {
      return invalid({ confirmPassword: "As senhas precisam ser iguais." });
    }
    if (isSignUp && values.acceptTerms !== "on") {
      return invalid({ acceptTerms: "Para criar a conta, aceite os Termos de uso e a Política de privacidade." });
    }
    if (challenge && !challengeToken) {
      setError("Aguarde a verificação de segurança terminar e tente novamente.");
      return;
    }

    setPending(true);
    try {
      const signUpPayload = () => ({ ...signUpSchema.parse(values), callbackURL: destination, acceptedLegalVersion: LEGAL_VERSION });
      const result = isSignUp
        ? await authClient.signUp.email(
          signUpPayload(),
          challenge ? { headers: { "x-captcha-response": challengeToken } } : undefined,
        )
        : await authClient.signIn.email({ ...signInSchema.parse(values), callbackURL: destination });

      if (result.error) {
        if (challenge) setChallengeReset((value) => value + 1);
        setError(result.error.status === 429 ? authErrorMessage("TOO_MANY_REQUESTS") : authErrorMessage(result.error.code));
        setPending(false);
        return;
      }

      if (isSignUp && !result.data?.token) {
        setSentTo(parsed.data.email);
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
    return fieldErrors[name] ? <p className={look.error} id={`auth-${name}-error`}>{fieldErrors[name]}</p> : null;
  }

  function field(name: string) {
    return {
      id: `auth-${name}`,
      name,
      className: look.field,
      "aria-invalid": !!fieldErrors[name],
      "aria-describedby": fieldErrors[name] ? `auth-${name}-error` : undefined,
    };
  }

  if (sentTo) {
    return (
      <div className="grid gap-4 text-[15px] leading-relaxed" role="status">
        <p className="text-[19px] leading-snug font-medium tracking-[-0.015em]">Confira seu e-mail</p>
        <p>
          Enviamos um link de confirmação para <strong className="break-all font-medium">{sentTo}</strong>. Abra o link em até 24 horas para entrar na Justisia.
        </p>
        <p className="text-sm text-muted-foreground">
          Se a mensagem não chegar em alguns minutos, confira a caixa de spam. Se você tentar entrar antes de confirmar, enviamos um novo link.
        </p>
        <Button asChild className={cn("mt-1 w-full text-[14.5px]", look.button)}>
          <Link prefetch={false} href="/sign-in">Ir para entrar</Link>
        </Button>
      </div>
    );
  }

  const wide = "sm:col-span-2";

  return (
    <form ref={formRef} onSubmit={submit} noValidate aria-busy={pending}>
      <fieldset disabled={pending || !hydrated} className={cn("flex min-w-0 flex-col gap-4", isSignUp && "sm:grid sm:grid-cols-2 sm:gap-x-3.5")}>
        {isSignUp && (
          <>
            <div className="grid gap-1.5">
              <Label htmlFor="auth-name" className={look.label}>Nome completo</Label>
              <Input {...field("name")} autoComplete="name" placeholder="Seu nome completo" required maxLength={120} />
              {fieldError("name")}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="auth-officeName" className={look.label}>Nome do escritório</Label>
              <Input {...field("officeName")} autoComplete="organization" placeholder="Seu escritório" required maxLength={160} />
              {fieldError("officeName")}
            </div>
          </>
        )}

        <div className={cn("grid gap-1.5", isSignUp && wide)}>
          <Label htmlFor="auth-email" className={look.label}>E-mail</Label>
          <Input {...field("email")} type="email" autoComplete="email" placeholder="voce@escritorio.com.br" required maxLength={254} />
          {fieldError("email")}
        </div>

        <div className="grid gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="auth-password" className={look.label}>Senha</Label>
            {!isSignUp && (
              <Link prefetch={false} href="/recover-password" className={cn("text-[12.5px] text-muted-foreground", look.link)}>
                Esqueci minha senha
              </Link>
            )}
          </div>
          <div className="relative">
            <Input
              {...field("password")}
              type={showPassword ? "text" : "password"}
              autoComplete={isSignUp ? "new-password" : "current-password"}
              placeholder={isSignUp ? "Pelo menos 8 caracteres" : "Sua senha"}
              required
              maxLength={128}
              className={cn(look.field, "pr-12")}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
              aria-pressed={showPassword}
              className={cn("absolute inset-y-1 right-1.5 h-auto", look.reveal)}
            >
              {showPassword ? <EyeSlashIcon className="size-4" /> : <EyeIcon className="size-4" />}
            </Button>
          </div>
          {fieldError("password")}
        </div>

        {isSignUp && (
          <>
            <div className="grid gap-1.5">
              <Label htmlFor="auth-confirmPassword" className={look.label}>Confirmar senha</Label>
              <Input
                {...field("confirmPassword")}
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder="Repita sua senha"
                required
                maxLength={128}
              />
              {fieldError("confirmPassword")}
            </div>

            <div className={cn("grid gap-1.5", wide)}>
              <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm leading-relaxed text-muted-foreground">
                <input
                  id="auth-acceptTerms"
                  name="acceptTerms"
                  type="checkbox"
                  className="mt-1 size-4 shrink-0 accent-foreground"
                  aria-invalid={!!fieldErrors.acceptTerms}
                  aria-describedby={fieldErrors.acceptTerms ? "auth-acceptTerms-error" : undefined}
                />
                <span>
                  Li e aceito os{" "}
                  <Link prefetch={false} href="/termos-de-uso" target="_blank" rel="noopener noreferrer" className={cn("text-foreground", look.link)}>
                    Termos de uso<span className="sr-only"> (abre em nova aba)</span>
                  </Link>
                  {" e a "}
                  <Link prefetch={false} href="/politica-privacidade" target="_blank" rel="noopener noreferrer" className={cn("text-foreground", look.link)}>
                    Política de privacidade<span className="sr-only"> (abre em nova aba)</span>
                  </Link>
                  .
                </span>
              </label>
              {fieldError("acceptTerms")}
            </div>

            {challenge && (
              <div className={wide}>
                <TurnstileWidget
                  siteKey={challenge}
                  action="sign-up"
                  resetKey={challengeReset}
                  onToken={setChallengeToken}
                  onError={setError}
                />
              </div>
            )}
          </>
        )}

        {error && (
          <p className={cn("flex items-start gap-2 text-sm font-medium text-destructive", isSignUp && wide)} role="alert">
            <WarningCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}

        <Button type="submit" className={cn("mt-1 w-full gap-2 text-[14.5px] font-medium", isSignUp && wide, look.button)}>
          {pending && <CircleNotchIcon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          {isSignUp
            ? (pending ? "Criando conta…" : `Começar ${TRIAL_DAYS} dias grátis`)
            : (pending ? "Entrando…" : "Entrar")}
        </Button>
      </fieldset>
    </form>
  );
}
