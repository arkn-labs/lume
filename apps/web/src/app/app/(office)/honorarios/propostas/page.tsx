import { redirect } from 'next/navigation';
import { legacyHonorariosHref, queryOf } from '@/lib/office-routes';

/** Propostas moved with Honorários into Financeiro; old addresses keep their query. */
export default async function LegacyFeeQuotesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(legacyHonorariosHref(`/app/honorarios/propostas${queryOf(await searchParams)}`)!);
}
