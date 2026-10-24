import { redirect } from 'next/navigation';
import { getPortalSession } from '@/lib/client-portal/session';
import { PortalAuthForm } from '@/components/client-portal/auth-form';
import { database } from '@/lib/database';
import { portalInvitation } from '@/lib/client-portal/invitations';
export default async function ClientSignIn({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  const { invite } = await searchParams;
  const token = typeof invite === 'string' && /^[A-Za-z0-9_-]{43}$/.test(invite) ? invite : undefined;
  if (await getPortalSession()) redirect(token ? `/client/invite/${token}` : '/client');
  // An invitation that is still good tells which address it is for; the person only types the password.
  const invitation = token ? await portalInvitation(database, token).catch(() => null) : null;
  return <PortalAuthForm mode="sign-in" invite={token} email={invitation?.email} />;
}
