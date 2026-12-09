import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = { referrer: 'no-referrer', robots: { index: false, follow: false } };
// The recovery screens stand on the landing's daylight paper, and so does the browser's bar.
export const viewport: Viewport = { themeColor: '#F6F7FA' };

// The office's recovery screens draw their own frame (`AuthShell`), like sign-in.
export default function RecoveryLayout({ children }: { children: React.ReactNode }) {
  return children;
}
