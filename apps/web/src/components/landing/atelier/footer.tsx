import Link from "next/link";
import { LumeLogo } from "@/components/lume-logo";
import { InstallApp } from "@/components/pwa-provider";
import { NAV_ITEMS } from "@/components/landing/atelier/nav";

const link = "inline-flex min-h-11 items-center text-muted-foreground transition-colors duration-150 ease-(--ease) hover:text-foreground md:min-h-7";
const heading = "mb-2 text-[13px] font-medium text-foreground";

/** The public pages' footer: the mark, one sentence about the product and the links in columns. */
export function AtelierFooter({
  contactEmail,
  description,
  homePrefix = "",
}: {
  contactEmail: string;
  description: string;
  homePrefix?: string;
}) {
  return (
    <footer className="jx-light border-t border-line pt-16 pb-[calc(2rem+env(safe-area-inset-bottom))] print:hidden">
      <div className="mx-auto max-w-[1240px] px-[var(--jx-gutter)]">
      <div className="grid grid-cols-2 gap-x-[var(--jx-gutter)] gap-y-12 text-[13.5px] md:grid-cols-6">
        <div className="col-span-2">
          <Link prefetch={false} href="/" aria-label="Justisia, início" className="inline-flex items-center gap-2.5 text-[18px] font-medium tracking-[-0.02em] text-foreground">
            <LumeLogo className="h-7" />
            <span>Justisia</span>
          </Link>
          <p className="mt-4 max-w-[36ch] leading-relaxed text-muted-foreground">
            {description}
          </p>
        </div>
        <nav aria-label="Na página" className="flex flex-col md:col-start-3">
          <p className={heading}>Na página</p>
          {NAV_ITEMS.map(item => (
            <Link key={item.href} prefetch={false} href={`${homePrefix}${item.href}`} className={link}>{item.label}</Link>
          ))}
          <Link prefetch={false} href={`${homePrefix}#perguntas`} className={link}>Perguntas</Link>
        </nav>
        <nav aria-label="Acesso" className="flex flex-col">
          <p className={heading}>Acesso</p>
          <Link prefetch={false} href="/sign-in" className={link}>Entrar</Link>
          <Link prefetch={false} href="/sign-up" className={link}>Criar conta</Link>
          <Link prefetch={false} href="/planos" className={link}>Planos</Link>
          <Link prefetch={false} href="/client" className={link}>Portal do cliente</Link>
          {/* Public: whoever received a signed PDF checks it here without an account. */}
          <Link prefetch={false} href="/verify" className={link}>Conferir PDF assinado</Link>
          <InstallApp label="Instalar a Justisia" className="mt-3 h-11 self-start rounded-lg border border-border-strong bg-card px-3 text-[13px] text-foreground hover:bg-accent hover:text-foreground md:h-9" />
        </nav>
        <nav aria-label="Comparativos" className="flex flex-col">
          <p className={heading}>Comparativos</p>
          <Link prefetch={false} href="/conferencia-de-citacoes" className={link}>Conferência de citações</Link>
          <Link prefetch={false} href="/justisia-vs-chatgpt" className={link}>Justisia vs. ChatGPT</Link>
          <Link prefetch={false} href="/justisia-vs-claude" className={link}>Justisia vs. Claude</Link>
        </nav>
        <nav aria-label="Institucional" className="flex flex-col">
          <p className={heading}>Institucional</p>
          <Link prefetch={false} href="/sobre" className={link}>Sobre</Link>
          <Link prefetch={false} href="/politica-privacidade" className={link}>Privacidade</Link>
          <Link prefetch={false} href="/termos-de-uso" className={link}>Termos de uso</Link>
          <a href={`mailto:${contactEmail}`} className={`${link} break-all`}>{contactEmail}</a>
        </nav>
      </div>

      <div className="mt-14 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6 text-[13px] text-subtle-foreground">
        <span>© 2026 Justisia</span>
        <a href={`mailto:${contactEmail}`} className="transition-colors duration-150 ease-(--ease) hover:text-foreground">{contactEmail}</a>
      </div>
      </div>
    </footer>
  );
}
