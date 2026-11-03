import { redirect } from 'next/navigation';
import { legacyAgendaHref, queryOf } from '@k5/contracts/office-routes';

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/** A task's old address, still in notifications and messages, opens it in Calendário. */
export default async function LegacyTaskPage({ params, searchParams }: Props) {
  const [{ id }, search] = await Promise.all([params, searchParams]);
  redirect(legacyAgendaHref(`/app/agenda/tasks/${encodeURIComponent(id)}${queryOf(search)}`)!);
}
