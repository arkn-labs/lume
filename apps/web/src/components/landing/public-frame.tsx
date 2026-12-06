import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { sans } from "@/components/landing/fonts";
import { LumeLogo } from "@/components/lume-logo";
import { InstallApp } from "@/components/pwa-provider";
import { accessPath } from "@/lib/access-paths";
import { cn } from "@/lib/utils";

/** The landing's link styles, shared by every public surface. */
export const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-ring";
export const colorShift = "transition-colors duration-150 ease-(--ease)";
export const quietLink = cn("inline-flex min-h-11 items-center rounded-full px-3 text-[14px] text-muted-foreground hover:text-foreground md:min-h-9", colorShift, focusRing);
export const inkPill = cn("inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-[14px] font-medium text-primary-foreground hover:bg-primary/85 md:min-h-9", colorShift, focusRing);
const footerLink = cn("inline-flex min-h-11 items-center rounded-full px-2.5 text-[14px] text-muted-foreground hover:text-foreground md:min-h-9", colorShift, focusRing);

/** Where "Entrar" and "Criar conta" lead: the landing's own card in place, or the landing from elsewhere. */
type Access = "anchor" | "route";
const accessLink = (access: Access, mode: "entrar" | "criar") => access === "anchor"
  ? { href: "#acesso", "data-access": mode }
  : { href: accessPath(mode) };

/** The landing's glass pill, held at the top of a public page: the logo, "Entrar" and "Criar conta". */
export function PublicHeader() {
  return (
    <header className="sticky top-0 z-40 flex justify-center px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] print:hidden">
      <div className="glass flex h-14 w-max items-center gap-1 rounded-full py-1.5 pr-1.5 pl-2 md:h-12">
        <PublicHeaderLinks access="route" />
      </div>
    </header>
  );
}

/**
 * The contents of a public header pill. The landing's pill only appears after the hero, which already
 * shows the name, so it passes `wordmark={false}` and shows the logo alone.
 */
export function PublicHeaderLinks({ access, wordmark = true }: { access: Access; wordmark?: boolean }) {
  return (
    <>
      <Link prefetch={false} href="/" aria-label="Justisia, início" className={cn("inline-flex min-h-11 items-center gap-2 rounded-full px-2 text-[17px] font-medium tracking-[-0.01em] md:min-h-9", focusRing)}>
        <LumeLogo className="h-7" />
        {wordmark && <span className="max-sm:sr-only">Justisia</span>}
      </Link>
      <nav aria-label="Acesso" className="ml-2 flex items-center gap-1">
        <a {...accessLink(access, "entrar")} className={quietLink}>Entrar</a>
        <a {...accessLink(access, "criar")} className={inkPill}>Criar conta</a>
      </nav>
    </>
  );
}

/** The landing's footer: a bordered grid with the stacked logo and every link, then the courthouse under the day sky. */
export function PublicFooter({ access = "route", className }: { access?: Access; className?: string }) {
  return (
    <footer className={cn("border-t border-line print:hidden", className)}>
      {/* The bordered grid: the stacked mark in its own cell, and every link in one row beside it. */}
      <div className="border-b border-line">
        <div className="mx-auto max-w-[1320px] px-3 sm:px-6">
          <div className="grid border-x border-line lg:grid-cols-5">
            <div className="flex flex-col items-center justify-center border-b border-line p-10 lg:border-r lg:border-b-0">
              <Link prefetch={false} href="/" aria-label="Justisia, início" className={cn("flex flex-col items-center gap-3 rounded-xl p-3 text-foreground", focusRing)}>
                <LumeLogo className="h-16" />
                <span className="text-[28px] leading-none font-medium tracking-[-0.03em] text-foreground">Justisia</span>
              </Link>
            </div>
            <nav aria-label="Rodapé" className="flex flex-wrap content-center items-center justify-center gap-x-1 gap-y-1 p-6 sm:p-10 lg:col-span-4 lg:justify-start">
              <a {...accessLink(access, "entrar")} className={footerLink}>Entrar</a>
              <a {...accessLink(access, "criar")} className={footerLink}>Criar conta</a>
              <Link prefetch={false} href="/planos" className={footerLink}>Planos</Link>
              <Link prefetch={false} href="/conferencia-de-citacoes" className={footerLink}>Conferência de citações</Link>
              <Link prefetch={false} href="/justisia-vs-chatgpt" className={footerLink}>Justisia vs. ChatGPT</Link>
              <Link prefetch={false} href="/justisia-vs-claude" className={footerLink}>Justisia vs. Claude</Link>
              <Link prefetch={false} href="/client" className={footerLink}>Portal do cliente</Link>
              <a href={access === "anchor" ? "#perguntas" : "/#perguntas"} className={footerLink}>Perguntas</a>
              <a href="mailto:contato@justisia.com.br" className={footerLink}>contato@justisia.com.br</a>
              <Link prefetch={false} href="/sobre" className={footerLink}>Sobre</Link>
              <Link prefetch={false} href="/politica-privacidade" className={footerLink}>Privacidade</Link>
              <Link prefetch={false} href="/termos-de-uso" className={footerLink}>Termos de uso</Link>
              <InstallApp label="Instalar a Justisia" className="rounded-full text-[14px]" />
              <span className="px-2.5 text-[13.5px] text-subtle-foreground">© 2026 Justisia</span>
            </nav>
          </div>
        </div>
      </div>

      {/* The courthouse under the day sky, across the full width. */}
      <div aria-hidden="true" className="relative aspect-[16/7] w-full overflow-hidden sm:aspect-[16/5.5]">
        <Image src="/media/footer-tribunal.webp" alt="" fill unoptimized sizes="100vw" loading="lazy" decoding="async" className="object-cover object-[50%_28%]" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-linear-to-b from-background via-background/70 to-transparent" />
      </div>
    </footer>
  );
}

/**
 * A public page outside the landing (the legal pages, not found, an error): daylight whatever theme
 * the office uses, in Geist, under the landing's header pill and over its footer.
 */
export function PublicPage({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn(sans.className, "landing-day flex min-h-dvh flex-col bg-background text-foreground")}>
      <PublicHeader />
      <div className={cn("flex-1", className)}>{children}</div>
      <PublicFooter className="mt-20" />
    </div>
  );
}
