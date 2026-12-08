import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { AuthAccessForm } from "@/components/landing/auth-access-form";
import { parseMessageClaimToken } from "@/components/messaging/claim-token";
import { accessPath } from "@/lib/access-paths";
import { TRIAL_DAYS } from "@/lib/billing/plan-copy";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const { invite, messageClaim } = await searchParams;
  return {
    title: "Entrar",
    description: "Entre na Justisia para acessar seus casos, minutas com citações conferidas e prazos do escritório.",
    robots: { index: false, follow: false },
    ...(invite || messageClaim ? { referrer: "no-referrer" as const } : {}),
  };
}

export default async function SignInPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const invite = typeof params.invite === "string" && /^[A-Za-z0-9_-]{43}$/.test(params.invite) ? params.invite : undefined;
  const messageClaim = parseMessageClaimToken(params.messageClaim);
  const returnTo = typeof params.returnTo === "string" ? params.returnTo : undefined;

  const subtitle = invite
    ? "Use o e-mail que recebeu o convite para entrar no escritório."
    : messageClaim
      ? "Use o e-mail que recebeu a mensagem para continuar."
      : "Acesse seus casos, minutas conferidas na fonte e prazos do escritório.";

  const signUpHref = accessPath("criar", { invite, messageClaim, returnTo });

  return (
    <AuthShell
      eyebrow="Acesso ao escritório"
      title="Entre na Justisia"
      subtitle={subtitle}
      painting="justisia"
      quote="Cada julgado conferido antes da peça sair."
      quoteDetail="Leia os autos no Cofre, redija no modelo Word do escritório e revise cada citação com link para a fonte."
      footer={
        <>
          <p>
            Ainda não tem conta?{" "}
            <Link prefetch={false} href={signUpHref}>
              Criar conta com {TRIAL_DAYS} dias grátis
            </Link>
          </p>
          <p>
            É cliente de um escritório?{" "}
            <Link prefetch={false} href="/client/sign-in">
              Acessar o portal do cliente
            </Link>
          </p>
        </>
      }
    >
      <AuthAccessForm mode="sign-in" invite={invite} messageClaim={messageClaim} returnTo={returnTo} />
    </AuthShell>
  );
}
