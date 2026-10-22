import Image from "next/image";
import Link from "next/link";
import { sans } from "@/components/landing/fonts";
import { LumeMark } from "@/components/lume-mark";
import { cn } from "@/lib/utils";

/**
 * The frame of the access screens, in the landing's daylight: on a computer Themis stands against the
 * sky on the right, and on the open sky to the left come the mark, the heading in white and one white
 * card with the form. On a phone the sky alone. The light theme holds whatever theme the office uses.
 */
export function AuthShell({ title, subtitle, children, footer }: { title: React.ReactNode; subtitle?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className={cn(sans.className, "landing-day relative isolate flex min-h-dvh flex-col overflow-hidden bg-linear-to-b from-[#0D5093] to-[#12569E] text-white")}>
      <div aria-hidden="true" className="absolute inset-0 -z-10 max-lg:hidden">
        <Image src="/media/themis.webp" alt="" fill priority unoptimized sizes="100vw" className="object-cover object-[35%_40%]" />
        <div className="absolute inset-0 bg-linear-to-r from-[#0D5093]/70 via-[#0D5093]/20 via-45% to-transparent to-60%" />
      </div>
      <div aria-hidden="true" className="sky-lines pointer-events-none absolute top-0 left-0 -z-10 h-[70%] w-[min(100%,720px)]" />
      <div className="mx-auto flex w-full max-w-[1320px] flex-1 flex-col px-6 pt-[calc(1.75rem+env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))] sm:px-10 lg:pt-10">
        <Link href="/" aria-label="Lume, início" className="-ml-2 inline-flex min-h-11 items-center gap-2.5 self-start rounded-full px-2 text-[22px] font-medium tracking-[-0.02em] outline-none focus-visible:ring-2 focus-visible:ring-white">
          <LumeMark width={28} height={28} aria-hidden="true" />Lume
        </Link>
        <main className="flex flex-1 flex-col justify-center py-10">
          <section aria-labelledby="auth-title" className="flex w-full max-w-[440px] flex-col">
            <h1 id="auth-title" className="text-[40px] leading-[1.04] font-medium tracking-[-0.035em] text-balance sm:text-[52px]">{title}</h1>
            {subtitle && <p className="mt-4 max-w-[420px] text-[17px] leading-relaxed text-pretty text-white/85">{subtitle}</p>}
            <div className="mt-8 rounded-[24px] bg-card p-6 text-foreground shadow-(--shadow-float) sm:p-7">{children}</div>
            {footer && <div className="mt-5 flex flex-col gap-3 text-[15px] text-white/85 [&_a]:text-white">{footer}</div>}
          </section>
        </main>
      </div>
    </div>
  );
}
