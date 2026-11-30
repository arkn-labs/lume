import { redirect } from 'next/navigation';
import { legacyHonorariosHref, queryOf } from '@/lib/office-routes';

/**
 * Honorários is now a view of Financeiro. Notifications, messages and emails still carry
 * `/app/honorarios…` addresses, so each one sends the person to the view it now lives in.
 */
export default async function LegacyHonorariosPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(legacyHonorariosHref(`/app/honorarios${queryOf(await searchParams)}`)!);
}
