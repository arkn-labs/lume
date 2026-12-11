import Link from 'next/link';
import { sans } from '@/components/landing/fonts';
import { LumeLogo } from '@/components/lume-logo';
import { cn } from '@/lib/utils';

const widths = { narrow: 'max-w-[760px]', default: 'max-w-[880px]', wide: 'max-w-[1120px]' } as const;

/**
 * The frame of the pages a person outside the office opens: `/sign`, `/verify` and the client
 * portal. It is the workspace's own frame, light whatever theme the office uses: a quiet bar with the
 * logo under a hairline, then the page flat on the paper in the canvas's column (DESIGN.md, "Canvas
 * page anatomy"). Nothing frames the page in a card, so whatever the page draws is never a card
 * inside a card.
 */
export function PaperFrame({ officeName, width = 'wide', home = '/', title, actions, children }: {
  officeName?: string;
  width?: keyof typeof widths;
  /** Where the logo leads: the public site, or the portal's own start. */
  home?: string;
  /** The page's `h1` for screen readers, when the page draws none of its own. */
  title?: string;
  /** The bar's own controls at its right end (the portal's account and sign-out). */
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const column = cn('mx-auto w-full min-w-0', widths[width]);
  return (
    <div className={cn(sans.className, 'landing-day landing-atelier flex min-h-dvh min-w-0 flex-col bg-background text-foreground')}>
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-[7px] focus:border focus:bg-card focus:px-4 focus:py-2">
        Ir para o conteúdo
      </a>
      <header className="border-b border-border bg-background pt-[env(safe-area-inset-top)]">
        <div className={cn(column, 'flex h-14 items-center gap-3 px-4 md:h-12 md:px-8')}>
          <Link prefetch={false} href={home} className="-ml-2 inline-flex min-h-11 shrink-0 items-center gap-2 rounded-[7px] px-2 text-[15px] font-medium tracking-[-0.02em] text-foreground md:min-h-9">
            <LumeLogo className="h-5" />
            <span>Justisia</span>
          </Link>
          {officeName && <p className="min-w-0 flex-1 truncate text-right text-[13.5px] text-muted-foreground">{officeName}</p>}
          {actions && <div className="ml-auto flex shrink-0 items-center gap-1">{actions}</div>}
        </div>
      </header>
      <main id="conteudo" tabIndex={-1} className={cn(column, 'flex-1 px-4 pt-6 pb-[calc(2.5rem+env(safe-area-inset-bottom))] outline-none md:px-8 md:pt-10 md:pb-16')}>
        {title && <h1 className="sr-only">{title}</h1>}
        {children}
      </main>
    </div>
  );
}
