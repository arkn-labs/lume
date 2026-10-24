import { redirect } from 'next/navigation';
import { legacyAgendaHref, queryOf } from '@/lib/office-routes';

/**
 * Escritório split into Calendário and Escritório. Notifications, messages and emails still carry
 * `/app/agenda…` addresses, so each one sends the person to the view it now lives in.
 */
export default async function LegacyAgendaPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(legacyAgendaHref(`/app/agenda${queryOf(await searchParams)}`)!);
}
