import { redirect } from 'next/navigation';
import { getPortalSession } from '@/lib/client-portal/session';
import { portalChoices } from '@/lib/client-portal/service';
import { ClientPortal } from '@/components/client-portal/portal';
export default async function ClientPage() {
  const session = await getPortalSession(); if (!session?.session.id) redirect('/client/sign-in');
  const choices = await portalChoices({ userId: session.user.id, sessionId: session.session.id });
  return <ClientPortal accesses={choices.accesses} />;
}
