import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { AuthAccessForm } from "@/components/landing/auth-access-form";
import { parseMessageClaimToken } from "@/components/messaging/claim-token";
import { accessPath } from "@/lib/access-paths";
import { TRIAL_DAYS } from "@/lib/billing/plan-copy";
import { turnstileSiteKey } from "@/lib/turnstile";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const { invite, messageClaim } = await searchParams;
  return {
    title: "Criar conta",
    description: `Comece com ${TRIAL_DAYS} dias grátis na Justisia, sem cadastrar cartão.`,
    robots: { index: false, follow: false },
    ...(invite || messageClaim ? { referrer: "no-referrer" as const } : {}),
  };
}

export default async function SignUpPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const invite = typeof params.invite === "string" && /^[A-Za-z0-9_-]{43}$/.test(params.invite) ? params.invite : undefined;
  const messageClaim = parseMessageClaimToken(params.messageClaim);
  const returnTo = typeof params.returnTo === "string" ? params.returnTo : undefined;

  const subtitle = invite
    ? "Crie sua conta com o e-mail que recebeu o convite para entrar no escritório."
    : messageClaim
      ? "Crie sua conta com o e-mail que recebeu a mensagem para continuar."
      : `Seu escritório começa com ${TRIAL_DAYS} dias grátis, sem cadastrar cartão.`;

  const signInHref = accessPath("entrar", { invite, messageClaim, returnTo });

  return (
    <AuthShell
      eyebrow={`${TRIAL_DAYS} dias grátis · Sem cartão`}
      title="Crie sua conta"
      subtitle={subtitle}
      painting="palacio"
      contentClassName="max-w-[520px]"
      quote="O software jurídico que trabalha ao lado do advogado, e não no lugar dele."
      quoteDetail="Isolamento por escritório, confirmação antes de agir, modelo Word preservado e assinatura pelo celular."
      footer={
        <p>
          Já tem uma conta?{" "}
          <Link prefetch={false} href={signInHref}>
            Entrar
          </Link>
        </p>
      }
    >
      <AuthAccessForm
        mode="sign-up"
        invite={invite}
        messageClaim={messageClaim}
        returnTo={returnTo}
        challengeKey={turnstileSiteKey()}
      />
    </AuthShell>
  );
}
