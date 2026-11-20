import { redirect } from 'next/navigation';
import { getPortalSession } from '@/lib/client-portal/session';
import { PortalAuthForm } from '@/components/client-portal/auth-form';
import { database } from '@/lib/database';
import { portalInvitation } from '@/lib/client-portal/invitations';
import { safePortalNext } from '@/lib/client-portal/safe-next';

export default async function ClientSignIn({ searchParams }: { searchParams: Promise<{ invite?: string; next?: string }> }) {
  const { invite, next } = await searchParams;
  const token = typeof invite === 'string' && /^[A-Za-z0-9_-]{43}$/.test(invite) ? invite : undefined;
  const safeNext = safePortalNext(next);
  if (await getPortalSession()) redirect(token ? `/client/invite/${token}` : (safeNext ?? '/client'));
  // An invitation that is still good tells which address it is for; the person can sign in directly.
  const invitation = token ? await portalInvitation(database, token).catch(() => null) : null;
  return <PortalAuthForm mode="sign-in" invite={token} email={invitation?.email} officeName={invitation?.officeName} next={safeNext} />;
}
