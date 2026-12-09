import { accessPath } from '@/lib/access-paths';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getSession } from '@/lib/session';
import { AddressClaim } from '@/components/messaging/address-claim';
import { parseMessageClaimToken } from '@/components/messaging/claim-token';
import { Button } from '@/components/ui/button';
import { AuthShell } from '@/components/auth-shell';

// The access frame is the landing's daylight paper, and so is the browser's bar.
export const viewport = { themeColor: '#F6F7FA' };
export const metadata = { title: 'Confirmar endereço', robots: { index: false, follow: false }, referrer: 'no-referrer' as const };

export default async function MessageClaimPage({ params }: { params: Promise<{ token: string }> }) {
  const token = parseMessageClaimToken((await params).token);
  if (!token) notFound();
  const session = await getSession();
  if (session) return <AddressClaim token={token} email={session.user.email} />;
  return <AuthShell title="Você recebeu uma mensagem" subtitle="Entre ou crie sua conta com o e-mail que recebeu o convite. Depois, confirme seu endereço para continuar.">
    <div className="grid gap-3">
      <Button asChild size="lg" className="w-full text-[15px]"><Link href={accessPath("entrar", { messageClaim: token })}>Entrar</Link></Button>
      <Button asChild size="lg" variant="outline" className="w-full text-[15px]"><Link href={accessPath("criar", { messageClaim: token })}>Criar conta</Link></Button>
    </div>
  </AuthShell>;
}
