"use client";

import Link from "next/link";
import { sans } from "@/components/landing/fonts";
import { LumeLogo } from "@/components/lume-logo";
import { Button } from "@/components/ui/button";
import { useReportError } from '@/lib/observability/use-report-error';
import { cn } from "@/lib/utils";

/**
 * An error that reached the root: in the landing's daylight and voice, whoever hit it. It has no
 * "Entrar" or "Criar conta", since a signed-in person can land here from the office too.
 */
export default function ErrorPage({ error, reset, retry }: { error: Error & { digest?: string }; reset?: () => void; retry?: () => void }) {
  useReportError(error);
  return (
    <div className={cn(sans.className, "landing-day flex min-h-dvh flex-col items-center justify-center gap-4 bg-background px-6 py-16 text-center text-foreground")}>
      <Link href="/" aria-label="Tensor Jud, início" className="mb-4 inline-flex min-h-11 items-center gap-2 rounded-full px-2 text-[17px] font-medium tracking-[-0.01em] outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <LumeLogo className="h-7" />Tensor Jud
      </Link>
      <h1 className="text-[36px] leading-[1.05] font-normal tracking-[-0.03em] text-balance sm:text-[44px]">Não foi possível carregar esta página</h1>
      <p className="max-w-[46ch] text-[16px] leading-relaxed text-pretty text-muted-foreground">Tente novamente em instantes.</p>
      <Button size="lg" className="mt-4 text-[15px]" onClick={retry ?? reset}>Tentar novamente</Button>
    </div>
  );
}
