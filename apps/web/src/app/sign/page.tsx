import type { Metadata, Viewport } from 'next';
import { connection } from 'next/server';
import { PublicSign } from '@/components/sign/public-sign';
import { turnstileSiteKey } from '@/lib/turnstile';

// The link's token stays in the fragment: no referrer, no index, no cache (`withSignPagePrivacy`, next.config.ts).
export const metadata: Metadata = {
  title: 'Assinar documento',
  referrer: 'no-referrer',
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
};
export const viewport: Viewport = { themeColor: '#0063B8' };

export default async function SignPage() {
  // The Turnstile key is read per request, as the deployment sets it.
  await connection();
  return <PublicSign siteKey={turnstileSiteKey()} />;
}
