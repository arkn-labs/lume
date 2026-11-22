import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getPortalSession } from '@/lib/client-portal/session';
import { portalHasPassword } from '@/lib/client-portal/password';
import { database } from '@/lib/database';
import { PortalAccount } from '@/components/client-portal/account';

export const metadata: Metadata = { title: 'Sua conta · Portal do cliente' };

/** The client's account: the optional password (create or change) and signing out. */
export default async function ClientAccount() {
  const session = await getPortalSession();
  if (!session) redirect(`/client/sign-in?next=${encodeURIComponent('/client/conta')}`);
  return <PortalAccount email={session.user.email} hasPassword={await portalHasPassword(database, session.user.id)} />;
}
