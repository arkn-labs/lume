import { redirect } from 'next/navigation';
import { legacyAgendaHref, queryOf } from '@k5/contracts/office-routes';

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/** A client's old address, still in notifications and messages, opens it in Escritório. */
export default async function LegacyClientPage({ params, searchParams }: Props) {
  const [{ id }, search] = await Promise.all([params, searchParams]);
  redirect(legacyAgendaHref(`/app/agenda/clients/${encodeURIComponent(id)}${queryOf(search)}`)!);
}
