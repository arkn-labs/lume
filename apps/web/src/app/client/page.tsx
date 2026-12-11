import type { Viewport } from 'next';
import { redirect } from 'next/navigation';
import { getPortalSession } from '@/lib/client-portal/session';
import { portalChoices } from '@/lib/client-portal/service';
import { ClientPortal } from '@/components/client-portal/portal';

// The portal sits on the paper under a quiet bar (`PaperFrame`); the access screens keep the layout's sky.
export const viewport: Viewport = { themeColor: '#FCFDFE' };
export default async function ClientPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [session, params] = await Promise.all([getPortalSession(), searchParams]);
  // A link to an item keeps it through sign-in; `parsePortalLink` (client.ts) validates it on the way in.
  const link = new URLSearchParams();
  for (const name of ['acesso', 'item']) { const value = params[name]; if (typeof value === 'string' && value.length <= 140) link.set(name, value); }
  const query = link.toString();
  if (!session?.session.id) redirect(query ? `/client/sign-in?next=${encodeURIComponent(`/client?${query}`)}` : '/client/sign-in');
  const choices = await portalChoices({ userId: session.user.id, sessionId: session.session.id });
  return <ClientPortal accesses={choices.accesses} link={query} />;
}
