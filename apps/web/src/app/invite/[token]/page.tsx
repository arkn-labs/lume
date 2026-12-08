import { accessPath } from '@/lib/access-paths';
import Link from 'next/link';
import { getSession } from '@/lib/session';
import { InvitationAcceptance } from '@/components/collaboration-panel';
import { AuthShell } from '@/components/auth-shell';
import { Button } from '@/components/ui/button';

// The access frame is the landing's daylight paper, and so is the browser's bar.
export const viewport = { themeColor: '#F4F4F0' };
export const metadata = { title: 'Convite', robots: { index: false, follow: false }, referrer: 'no-referrer' as const };
export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!await getSession()) return <AuthShell title="Você recebeu um convite" subtitle="Entre ou crie sua conta com o e-mail que recebeu o convite para continuar.">
    <div className="grid gap-3">
      <Button asChild size="lg" className="w-full text-[15px]"><Link href={accessPath("entrar", { invite: token })}>Entrar</Link></Button>
      <Button asChild size="lg" variant="outline" className="w-full text-[15px]"><Link href={accessPath("criar", { invite: token })}>Criar conta</Link></Button>
    </div>
  </AuthShell>;
  return <InvitationAcceptance token={token} />;
}
