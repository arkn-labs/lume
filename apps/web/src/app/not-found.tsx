import Link from "next/link";
import { inkPill, PublicPage } from "@/components/landing/public-frame";

export default function NotFound() {
  return (
    <PublicPage className="flex flex-col items-center justify-center px-6 py-24 text-center">
      <h1 className="text-[36px] leading-[1.05] font-normal tracking-[-0.03em] text-balance sm:text-[44px]">Página não encontrada</h1>
      <p className="mt-4 max-w-[46ch] text-[16px] leading-relaxed text-pretty text-muted-foreground">Confira o endereço ou volte ao início.</p>
      <Link href="/" className={`${inkPill} mt-8`}>Voltar ao início</Link>
    </PublicPage>
  );
}
