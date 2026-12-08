import Link from "next/link";
import { LumeLogo } from "@/components/lume-logo";
import { InstallApp } from "@/components/pwa-provider";
import { NAV_ITEMS } from "@/components/landing/atelier/nav";

const link = "inline-flex min-h-11 items-center text-[var(--jx-paper-dim)] transition-colors duration-150 ease-(--ease) hover:text-[var(--jx-paper-ink)] md:min-h-7";

/** The landing and public pages' footer: warm daylight paper, links in columns, and the name across the foot. */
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
    <footer className="jx-light relative overflow-hidden border-t border-[var(--jx-paper-line)] px-[var(--jx-gutter)] pt-24 pb-[calc(2rem+env(safe-area-inset-bottom))] print:hidden">
      <div className="grid grid-cols-2 gap-x-[var(--jx-gutter)] gap-y-12 text-[13.5px] md:grid-cols-6">
        <div className="col-span-2">
          <Link prefetch={false} href="/" aria-label="Justisia, início" className="inline-flex items-center gap-2.5 text-[20px] font-medium tracking-[-0.02em] text-[var(--jx-paper-ink)]">
            <LumeLogo className="h-8" />
            <span>Justisia</span>
          </Link>
          <p className="mt-5 max-w-[34ch] leading-relaxed text-[var(--jx-paper-dim)]">
            {description}
          </p>
        </div>
        <nav aria-label="Na página" className="flex flex-col md:col-start-3">
          <p className="jx-label mb-3 text-[var(--jx-paper-faint)]">Na página</p>
          {NAV_ITEMS.map(item => (
            <Link key={item.href} prefetch={false} href={`${homePrefix}${item.href}`} className={link}>{item.label}</Link>
          ))}
          <Link prefetch={false} href={`${homePrefix}#perguntas`} className={link}>Perguntas</Link>
        </nav>
        <nav aria-label="Acesso" className="flex flex-col">
          <p className="jx-label mb-3 text-[var(--jx-paper-faint)]">Acesso</p>
          <Link prefetch={false} href="/sign-in" className={link}>Entrar</Link>
          <Link prefetch={false} href="/sign-up" className={link}>Criar conta</Link>
          <Link prefetch={false} href="/planos" className={link}>Planos</Link>
          <Link prefetch={false} href="/client" className={link}>Portal do cliente</Link>
          <InstallApp label="Instalar a Justisia" className="mt-3 h-11 self-start rounded-none border border-[var(--jx-paper-line-strong)] bg-transparent px-3 text-[13px] text-[var(--jx-paper-ink)] hover:bg-[var(--jx-paper-ink)] hover:text-[var(--jx-paper)] md:h-9" />
        </nav>
        <nav aria-label="Comparativos" className="flex flex-col">
          <p className="jx-label mb-3 text-[var(--jx-paper-faint)]">Comparativos</p>
          <Link prefetch={false} href="/conferencia-de-citacoes" className={link}>Conferência de citações</Link>
          <Link prefetch={false} href="/justisia-vs-chatgpt" className={link}>Justisia vs. ChatGPT</Link>
          <Link prefetch={false} href="/justisia-vs-claude" className={link}>Justisia vs. Claude</Link>
        </nav>
        <nav aria-label="Institucional" className="flex flex-col">
          <p className="jx-label mb-3 text-[var(--jx-paper-faint)]">Institucional</p>
          <Link prefetch={false} href="/sobre" className={link}>Sobre</Link>
          <Link prefetch={false} href="/politica-privacidade" className={link}>Privacidade</Link>
          <Link prefetch={false} href="/termos-de-uso" className={link}>Termos de uso</Link>
          <a href={`mailto:${contactEmail}`} className={`${link} break-all`}>{contactEmail}</a>
        </nav>
      </div>

      <p aria-hidden="true" className="jx-display mt-24 -mb-[0.14em] text-center text-[24vw] leading-[0.8] text-[rgb(14_20_32/0.055)] select-none">
        Justisia
      </p>

      <div className="relative flex flex-wrap items-center justify-between gap-3 border-t border-[var(--jx-paper-line)] pt-6 text-[12.5px] text-[var(--jx-paper-faint)]">
        <span>© 2026 Justisia</span>
        <a href={`mailto:${contactEmail}`} className="transition-colors hover:text-[var(--jx-paper-ink)]">{contactEmail}</a>
      </div>
    </footer>
  );
}
