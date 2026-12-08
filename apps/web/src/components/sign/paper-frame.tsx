import Link from 'next/link';
import { sans } from '@/components/landing/fonts';
import { LumeLogo } from '@/components/lume-logo';
import { cn } from '@/lib/utils';

/** The daylight atelier paper frame for public document signing and verification. */
export function PaperFrame({ officeName, narrow = false, children }: { officeName?: string; narrow?: boolean; children: React.ReactNode }) {
  return (
    <div className={cn(sans.className, 'landing-atelier min-h-dvh')}>
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:border focus:bg-card focus:px-4 focus:py-2">
        Ir para o conteúdo
      </a>
      <header className="sticky top-0 z-40 border-b border-[var(--jx-paper-line)] bg-[rgb(244_244_240/0.88)] pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div className={cn('mx-auto flex h-16 w-full items-center justify-between gap-3 px-[var(--jx-gutter)]', narrow ? 'max-w-3xl' : 'max-w-6xl')}>
          <Link prefetch={false} href="/" className="inline-flex min-h-11 items-center gap-2.5 text-[17px] font-medium tracking-[-0.02em] text-[var(--jx-paper-ink)]">
            <LumeLogo className="h-6" />
            <span>Justisia</span>
          </Link>
          {officeName && <p className="min-w-0 truncate text-[14px] text-muted-foreground">{officeName}</p>}
        </div>
      </header>
      <main id="conteudo" tabIndex={-1} className={cn('relative mx-auto w-full min-w-0 px-[var(--jx-gutter)] py-10 pb-[calc(3rem+env(safe-area-inset-bottom))] outline-none md:py-14', narrow ? 'max-w-3xl' : 'max-w-6xl')}>
        <div className="jx-crop min-w-0 border border-[var(--jx-paper-line-strong)] bg-card px-5 py-7 shadow-(--shadow-float) md:px-10 md:py-10">
          {children}
        </div>
      </main>
    </div>
  );
}
