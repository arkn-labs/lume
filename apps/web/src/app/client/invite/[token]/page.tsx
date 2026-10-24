import { redirect } from 'next/navigation';
import { getPortalSession } from '@/lib/client-portal/session';
import { database } from '@/lib/database';
import { portalInvitation } from '@/lib/client-portal/invitations';
import { CapabilityError } from '@/lib/capabilities/errors';
import { PortalAuthForm } from '@/components/client-portal/auth-form';
import { AuthShell } from '@/components/auth-shell';
export default async function ClientInvite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invitation = await portalInvitation(database, token).catch(error => { if (!(error instanceof CapabilityError)) throw error; return null; });
  if (!invitation) return <AuthShell title="Convite indisponível"><p className="text-[15px] leading-relaxed">Este convite foi usado, revogado ou expirou. Peça um novo link ao escritório.</p></AuthShell>;
  const session = await getPortalSession();
  // Someone who already has an account for this address (a client coming back, or of another office) signs in to accept; choosing a new password would fail.
  if (!session && await database.prepare('SELECT 1 FROM "user" WHERE lower(email)=lower(?)').get(invitation.email)) redirect(`/client/sign-in?invite=${encodeURIComponent(token)}`);
  return <PortalAuthForm mode="invite" token={token} email={invitation.email} officeName={invitation.officeName} clientName={invitation.clientName} signedInEmail={session?.user.email} />;
}
