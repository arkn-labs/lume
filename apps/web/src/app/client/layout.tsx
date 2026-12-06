import type { Metadata, Viewport } from 'next';
import { getPortalSession } from '@/lib/client-portal/session';
import { TermsGate } from '@/components/legal-gate';
import { sans } from '@/components/landing/fonts';
import { cn } from '@/lib/utils';
import { database } from '@/lib/database';
import { hasAcceptedAny, hasAcceptedCurrent } from '@/lib/legal-acceptance';
import { LEGAL_UPDATED_LABEL, LEGAL_VERSION } from '@/lib/legal-version';
import { BRAND_SITE_URL } from '@/lib/brand';
export const metadata: Metadata = {
  title: 'Portal do cliente',
  alternates: { canonical: `${BRAND_SITE_URL}client` },
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
};
// The access screens and the portal's band are the landing's sky, and so is the browser's bar.
export const viewport: Viewport = { themeColor: '#0063B8' };
export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  const session = await getPortalSession();
  if (session) {
    const [accepted, anyAccepted] = await Promise.all([
      hasAcceptedCurrent(database, session.user.id, 'terms'),
      hasAcceptedAny(database, session.user.id, 'terms'),
    ]);
    if (!accepted)
      return <TermsGate version={LEGAL_VERSION} updatedLabel={LEGAL_UPDATED_LABEL} firstTime={!anyAccepted} signInHref="/client/sign-in" portal />;
  }
  // Each screen draws its own frame: the access screens on the sky (AuthShell), the portal under its band.
  return <div className={cn(sans.className, "landing-day min-h-dvh min-w-0")}>{children}</div>;
}
