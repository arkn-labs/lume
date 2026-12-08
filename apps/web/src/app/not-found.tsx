import Link from "next/link";
import { inkPill, PublicPage } from "@/components/landing/public-frame";

export default function NotFound() {
  return (
    <PublicPage className="flex flex-col items-center justify-center px-[var(--jx-gutter)] py-28 text-center">
      <p className="jx-label text-[var(--jx-sky-deep)]">404</p>
      <h1 className="jx-display mt-4 text-[clamp(36px,5vw,72px)] text-[var(--jx-paper-ink)]">Página não encontrada</h1>
      <p className="mt-5 max-w-[46ch] text-[16px] leading-relaxed text-pretty text-muted-foreground">Confira o endereço ou volte ao início.</p>
      <Link prefetch={false} href="/" className={`${inkPill} mt-8`}>Voltar ao início</Link>
    </PublicPage>
  );
}
