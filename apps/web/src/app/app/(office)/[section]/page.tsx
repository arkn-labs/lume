import { officePage } from '@/components/lume/canvas-leaf';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { CanvasHeader, CanvasPage } from '@/components/canvas/canvas-page';
import { appNavigation } from '@/lib/navigation';
import { requireWorkspace } from '@/lib/session';

type Props = { params: Promise<{ section: string }>; searchParams: Promise<{ conversationId?: string; caseId?: string; doc?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { section } = await params;
  return { title: appNavigation.find(item => item.slug === section)?.label ?? 'Página não encontrada' };
}

async function SectionPage({ params, searchParams }: Props) {
  await requireWorkspace();
  const { section } = await params;
  const item = appNavigation.find(entry => entry.slug === section);
  if (!item) notFound();
  if (item.slug === 'agents') {
    const { conversationId, caseId, doc } = await searchParams;
    const destination = doc ? `/app/documents/${encodeURIComponent(doc)}` : caseId ? `/app/vault/cases/${encodeURIComponent(caseId)}` : '/app/command-center';
    const intent = new URLSearchParams({ lume: '1' });
    if (conversationId) intent.set('conversationId', conversationId);
    redirect(`${destination}?${intent}`);
  }
  return <CanvasPage>
    <CanvasHeader title={item.label} />
    <p className="text-[15px] text-muted-foreground">Em breve.</p>
  </CanvasPage>;
}

export default officePage('/app/[section]', SectionPage);
