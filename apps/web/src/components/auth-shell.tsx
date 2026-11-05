import Link from "next/link";
import { sans } from "@/components/landing/fonts";
import { HeroVideo } from "@/components/landing/landing-sections";
import { LumeLogo } from "@/components/lume-logo";
import { cn } from "@/lib/utils";

/**
 * The frame of the access screens (password recovery, client sign-in and invitations, office
 * invitations, message claims), drawn as the landing's hero: the flat day sky with its lines of
 * light, the film of Lady Justice behind it on a computer with the sky's blue over its left side,
 * and on the left the logo, the heading in white and one white card with the form. On a phone the
 * sky alone. It is light whatever theme the office uses (`landing-day`) and speaks Geist.
 */
export function AuthShell({ title, subtitle, children, footer }: { title: React.ReactNode; subtitle?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className={cn(sans.className, "landing-day relative isolate flex min-h-dvh flex-col overflow-hidden bg-day-sky text-white")}>
      <div aria-hidden="true" className="sky-lines pointer-events-none absolute top-0 left-0 -z-10 h-[70%] w-[min(100%,720px)]" />
      <div aria-hidden="true" className="absolute inset-0 -z-20 max-lg:hidden">
        <HeroVideo className="size-full -scale-x-100 object-cover object-[25%_50%]" />
        <div className="absolute inset-0 bg-linear-to-r from-day-sky/90 via-day-sky/50 via-40% to-transparent to-60%" />
      </div>
      <div className="mx-auto flex w-full max-w-[1320px] flex-1 flex-col px-6 pt-[calc(1.75rem+env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))] sm:px-10 lg:pt-10">
        <Link href="/" aria-label="Tensor Jud, início" className="-ml-2 inline-flex min-h-11 items-center gap-2.5 self-start rounded-full px-2 text-[22px] font-medium tracking-[-0.02em] outline-none focus-visible:ring-2 focus-visible:ring-white">
          <LumeLogo className="h-9" />Tensor Jud
        </Link>
        <main className="flex flex-1 flex-col justify-center py-10">
          <section aria-labelledby="auth-title" className="flex w-full max-w-[440px] flex-col">
            <h1 id="auth-title" className="text-[28px] leading-[1.18] font-normal tracking-[-0.025em] text-balance sm:text-[36px] xl:text-[40px]">{title}</h1>
            {subtitle && <p className="mt-4 max-w-[420px] text-[16px] leading-relaxed text-pretty text-white/85 sm:text-[17px]">{subtitle}</p>}
            <div className="mt-8 rounded-xl bg-card p-6 text-foreground shadow-(--shadow-float) sm:p-7">{children}</div>
            {footer && <div className="mt-5 flex flex-col gap-3 text-[15px] text-white/85 [&_a]:text-white">{footer}</div>}
          </section>
        </main>
      </div>
    </div>
  );
}
