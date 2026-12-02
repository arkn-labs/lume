import Link from 'next/link';
import { sans } from '@/components/landing/fonts';
import { LumeLogo } from '@/components/lume-logo';
import { cn } from '@/lib/utils';

/** The paper the document is read on, under a band of the day sky with the office's name. */
export function PaperFrame({ officeName, narrow = false, children }: { officeName?: string; narrow?: boolean; children: React.ReactNode }) {
  return <div className={cn(sans.className, 'landing-day min-h-dvh bg-canvas text-foreground')}>
    <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:border focus:bg-background focus:px-4 focus:py-2">Ir para o conteúdo</a>
    <header className="relative isolate overflow-hidden bg-day-sky text-white">
      <div aria-hidden="true" className="sky-lines pointer-events-none absolute top-0 left-0 -z-10 h-full w-[min(100%,720px)]" />
      <div className={cn('mx-auto flex w-full items-center justify-between gap-3 px-5 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-14 md:px-10 md:pb-16', narrow ? 'max-w-3xl' : 'max-w-6xl')}>
        <Link href="/" className="-ml-2 inline-flex min-h-11 items-center gap-2 rounded-full px-2 text-[15px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-white">
          <LumeLogo className="h-5" />Justisia
        </Link>
        {officeName && <p className="min-w-0 truncate text-[15px] text-white/85">{officeName}</p>}
      </div>
    </header>
    <main id="conteudo" tabIndex={-1} className={cn('relative mx-auto -mt-8 w-full min-w-0 px-3 pb-[calc(3rem+env(safe-area-inset-bottom))] outline-none md:px-6', narrow ? 'max-w-3xl' : 'max-w-6xl')}>
      <div className="min-w-0 rounded-[24px] bg-card px-5 py-7 shadow-(--shadow-float) md:px-10 md:py-10">{children}</div>
    </main>
  </div>;
}

