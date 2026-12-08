import Link from "next/link";
import { ArrowLeftIcon } from "@/components/ui/icons";
import { sans } from "@/components/landing/fonts";
import { LumeLogo } from "@/components/lume-logo";
import { cn } from "@/lib/utils";

type PaintingKey = "justisia" | "palacio" | "biblioteca";

const PAINTINGS: Record<PaintingKey, { src: string; srcSet: string; alt: string; position: string }> = {
  justisia: {
    src: "/landing/justisia-2560.webp",
    srcSet: "/landing/justisia-1280.webp 1280w, /landing/justisia-2560.webp 2560w",
    alt: "Pintura a óleo da estátua de mármore da Justiça sob nuvens ao amanhecer",
    position: "object-[72%_56%]",
  },
  palacio: {
    src: "/landing/palacio-1600.webp",
    srcSet: "/landing/palacio-900.webp 900w, /landing/palacio-1600.webp 1600w",
    alt: "Pintura a óleo dos arcos do Palácio da Justiça refletidos no espelho d'água",
    position: "object-center",
  },
  biblioteca: {
    src: "/landing/biblioteca-2560.webp",
    srcSet: "/landing/biblioteca-1280.webp 1280w, /landing/biblioteca-2560.webp 2560w",
    alt: "Pintura a óleo de uma antiga biblioteca jurídica iluminada pela luz da manhã",
    position: "object-[38%_50%]",
  },
};

/**
 * The frame of all access screens (sign-in, sign-up, password recovery, client portal sign-in,
 * office invitations and message claims), drawn in the landing's daylight atelier language: warm
 * paper and a crop-marked white card on the left, paired with a full-height oil painting on desktop.
 */
export function AuthShell({
  title,
  subtitle,
  eyebrow,
  painting = "justisia",
  quote = "Cada julgado conferido antes da peça sair.",
  quoteDetail = "Casos no Cofre, conferência de citações na fonte, modelo Word do escritório e portal do cliente no mesmo lugar.",
  contentClassName,
  children,
  footer,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  eyebrow?: React.ReactNode;
  painting?: PaintingKey;
  quote?: string;
  quoteDetail?: string;
  contentClassName?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const art = PAINTINGS[painting];

  return (
    <div className={cn(sans.className, "landing-atelier grid min-h-dvh grid-cols-1 lg:grid-cols-12")}>
      <div className="flex min-h-dvh flex-col px-[var(--jx-gutter)] pt-[calc(1.25rem+env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))] lg:col-span-7 xl:col-span-6">
        <header className="flex items-center justify-between gap-4">
          <Link
            prefetch={false}
            href="/"
            aria-label="Justisia, início"
            className="inline-flex min-h-11 items-center gap-2.5 text-[18px] font-medium tracking-[-0.02em] text-[var(--jx-paper-ink)]"
          >
            <LumeLogo className="h-6" />
            <span>Justisia</span>
          </Link>
          <Link
            prefetch={false}
            href="/"
            className="jx-chip gap-1.5 text-[12.5px] font-medium"
          >
            <ArrowLeftIcon className="size-3.5" aria-hidden="true" />
            Voltar ao site
          </Link>
        </header>

        <main className="mx-auto flex w-full flex-1 flex-col justify-center py-12 lg:py-14">
          <section aria-labelledby="auth-title" className={cn("mx-auto flex w-full max-w-[460px] flex-col", contentClassName)}>
            {eyebrow && (
              <p className="jx-label mb-3 text-[var(--jx-sky-deep)]">{eyebrow}</p>
            )}
            <h1 id="auth-title" className="jx-display text-[clamp(34px,4vw,54px)] text-[var(--jx-paper-ink)]">
              {title}
            </h1>
            {subtitle && (
              <p className="mt-4 max-w-[46ch] text-[15.5px] leading-relaxed text-pretty text-muted-foreground sm:text-[16px]">
                {subtitle}
              </p>
            )}
            <div className="jx-crop mt-8 border border-[var(--jx-paper-line-strong)] bg-card p-6 text-foreground shadow-(--shadow-float) sm:p-7">
              {children}
            </div>
            {footer && (
              <div className="mt-6 flex flex-col gap-2.5 text-[14px] text-muted-foreground [&_a]:text-foreground [&_a]:underline [&_a]:decoration-[var(--jx-paper-line-strong)] [&_a]:underline-offset-4 [&_a]:transition-colors [&_a:hover]:decoration-foreground">
                {footer}
              </div>
            )}
          </section>
        </main>
      </div>

      <aside
        aria-hidden="true"
        className="relative hidden overflow-hidden border-l border-[var(--jx-paper-line)] lg:col-span-5 lg:block xl:col-span-6"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- full-bleed atelier painting */}
        <img
          src={art.src}
          srcSet={art.srcSet}
          sizes="(min-width: 1024px) 50vw, 100vw"
          alt={art.alt}
          fetchPriority="high"
          decoding="async"
          className={cn("jx-cover jx-breathe", art.position)}
        />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(244_244_240/0.14)_0%,rgb(244_244_240/0)_42%,rgb(244_244_240/0.82)_86%,rgb(244_244_240/0.94)_100%)]" />
        <div className="relative flex h-full flex-col justify-end p-10 xl:p-14">
          <div className="jx-crop max-w-[460px] border border-[var(--jx-paper-line-strong)] bg-[rgb(255_255_255/0.86)] p-6 backdrop-blur-xl">
            <p className="font-serif text-[22px] leading-[1.22] tracking-[-0.01em] text-[var(--jx-paper-ink)] italic">
              “{quote}”
            </p>
            <p className="mt-3 text-[14px] leading-relaxed text-[var(--jx-paper-dim)]">
              {quoteDetail}
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
}
