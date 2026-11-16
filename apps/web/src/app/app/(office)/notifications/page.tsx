import { redirect } from 'next/navigation';
import { requireWorkspace } from '@/lib/session';

/**
 * Notifications are a panel beside the menu, not a place on the canvas; old links and the open
 * fallback land here and open the panel over Início.
 */
export default async function NotificationsPage() {
  await requireWorkspace();
  redirect('/app/command-center?notificacoes=1');
}
