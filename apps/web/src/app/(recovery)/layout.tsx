import type { Metadata } from 'next';

export const metadata: Metadata = { referrer: 'no-referrer', robots: { index: false, follow: false } };

// The office's recovery screens draw their own frame (`AuthShell`), like sign-in.
export default function RecoveryLayout({ children }: { children: React.ReactNode }) {
  return children;
}
