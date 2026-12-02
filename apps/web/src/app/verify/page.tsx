import type { Metadata, Viewport } from 'next';
import { connection } from 'next/server';
import { VerifyPage } from '@/components/sign/verify-page';
import { turnstileSiteKey } from '@/lib/turnstile';

export const metadata: Metadata = {
  title: 'Conferir documento assinado',
  description: 'Confira se um PDF assinado pela Justisia está íntegro e registrado.',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: '#0063B8' };

export default async function Verify() {
  await connection();
  return <VerifyPage siteKey={turnstileSiteKey()} />;
}
