import Link from "next/link";
import { LumeLogo } from "@/components/lume-logo";
import { InstallApp } from "@/components/pwa-provider";
import { NAV_ITEMS } from "@/components/landing/atelier/nav";

const link = "inline-flex min-h-11 items-center text-[var(--jx-pearl-dim)] transition-colors duration-150 ease-(--ease) hover:text-[var(--jx-pearl)] md:min-h-7";

/** The landing's footer: night ink, the links in columns, and the name across the foot of the page. */
export function AtelierFooter({ contactEmail, description }: { contactEmail: string; description: string }) {
  return (
    <footer className="jx-dark relative overflow-hidden px-[var(--jx-gutter)] pt-24 pb-[calc(2rem+env(safe-area-inset-bottom))]">
      <div className="grid grid-cols-2 gap-x-[var(--jx-gutter)] gap-y-12 text-[13.5px] md:grid-cols-6">
        <div className="col-span-2">
          <Link prefetch={false} href="/" aria-label="Justisia, início" className="inline-flex items-center gap-2.5 text-[20px] font-medium tracking-[-0.02em] text-[var(--jx-pearl)]">
            <LumeLogo className="h-8" />
            <span>Justisia</span>
          </Link>
          <p className="mt-5 max-w-[34ch] leading-relaxed text-[var(--jx-pearl-dim)]">
            {description}
          </p>
        </div>
        <nav aria-label="Na página" className="flex flex-col md:col-start-3">
          <p className="jx-label mb-3 text-[var(--jx-pearl-faint)]">Na página</p>
          {NAV_ITEMS.map(item => <a key={item.href} href={item.href} className={link}>{item.label}</a>)}
          <a href="#perguntas" className={link}>Perguntas</a>
        </nav>
        <nav aria-label="Acesso" className="flex flex-col">
          <p className="jx-label mb-3 text-[var(--jx-pearl-faint)]">Acesso</p>
          <a href="#acesso" data-access="entrar" className={link}>Entrar</a>
          <a href="#acesso" data-access="criar" className={link}>Criar conta</a>
          <Link prefetch={false} href="/planos" className={link}>Planos</Link>
          <Link prefetch={false} href="/client" className={link}>Portal do cliente</Link>
          <InstallApp label="Instalar a Justisia" className="mt-3 h-11 self-start rounded-none border border-[var(--jx-line-strong)] bg-transparent px-3 text-[13px] text-[var(--jx-pearl)] hover:bg-[var(--jx-pearl)] hover:text-[var(--jx-ink)] md:h-9" />
        </nav>
        <nav aria-label="Comparativos" className="flex flex-col">
          <p className="jx-label mb-3 text-[var(--jx-pearl-faint)]">Comparativos</p>
          <Link prefetch={false} href="/conferencia-de-citacoes" className={link}>Conferência de citações</Link>
          <Link prefetch={false} href="/justisia-vs-chatgpt" className={link}>Justisia vs. ChatGPT</Link>
          <Link prefetch={false} href="/justisia-vs-claude" className={link}>Justisia vs. Claude</Link>
        </nav>
        <nav aria-label="Institucional" className="flex flex-col">
          <p className="jx-label mb-3 text-[var(--jx-pearl-faint)]">Institucional</p>
          <Link prefetch={false} href="/sobre" className={link}>Sobre</Link>
          <Link prefetch={false} href="/politica-privacidade" className={link}>Privacidade</Link>
          <Link prefetch={false} href="/termos-de-uso" className={link}>Termos de uso</Link>
          <a href={`mailto:${contactEmail}`} className={`${link} break-all`}>{contactEmail}</a>
        </nav>
      </div>

      <p aria-hidden="true" className="jx-display mt-24 -mb-[0.14em] text-center text-[24vw] leading-[0.8] text-[rgb(236_233_226/0.06)] select-none">
        Justisia
      </p>

      <div className="relative flex flex-wrap items-center justify-between gap-3 border-t border-[var(--jx-line)] pt-6 text-[12.5px] text-[var(--jx-pearl-faint)]">
        <span>© 2026 Justisia</span>
        <a href={`mailto:${contactEmail}`} className="transition-colors hover:text-[var(--jx-pearl)]">{contactEmail}</a>
      </div>
    </footer>
  );
}
