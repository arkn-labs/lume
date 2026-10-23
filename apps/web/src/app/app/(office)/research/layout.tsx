import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { unreleasedModules } from '@/lib/navigation';

/** Pesquisa is still being developed: its pages stay in the code but do not open for the office. */
export default function ResearchLayout({ children }: { children: ReactNode }) {
  if (unreleasedModules.has('research')) notFound();
  return children;
}
