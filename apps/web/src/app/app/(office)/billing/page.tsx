import { officePage } from '@/components/lume/canvas-leaf';
import { requireWorkspace } from '@/lib/session';
import { billingOverview, billingSettings, syncPendingCheckouts } from '@/lib/billing/office-billing';
import { BillingPanel } from '@/components/billing-panel';
import { subscriptionsForOffice, syncOfficeSubscriptions } from '@/lib/billing/subscriptions';
import { usageMeter, usageSettings } from '@/lib/billing/usage';
import { EXTRA_USAGE_PERCENTS, extraUsageMicro, extraUsagePriceCents } from '@/lib/billing/usage-pricing';
import { moduleAccess, modulePrices } from '@/lib/billing/modules';
import { appNavigation, navIsReleased } from '@/lib/navigation';
import { isAdsEnabled } from '@/lib/ads/rollout';

export const metadata = { title: 'Plano' };

type Props = { searchParams: Promise<{ pagamento?: string }> };

async function BillingPage({ searchParams }: Props) {
  const { office, user } = await requireWorkspace();
  // Coming back from the checkout, the payment may be settled before the webhook arrives (and
  // locally no webhook arrives at all), so the pending checkouts are read from AbacatePay first.
  if (billingSettings().configured) await syncPendingCheckouts(office.officeId).catch(() => undefined);
  if (billingSettings().configured) await syncOfficeSubscriptions(office.officeId).catch(() => undefined);
  const overview = await billingOverview(office.officeId);
  const { pagamento } = await searchParams;
  const [subscriptions, meter, settings, access, prices, adsEnabled] = await Promise.all([subscriptionsForOffice(office.officeId), usageMeter(office.officeId, user.id), usageSettings(),
    moduleAccess(office.officeId), modulePrices(), isAdsEnabled({ officeId: office.officeId, userId: user.id })]);
  // Only released modules are sold; Anúncios also waits for its rollout to reach the office.
  const released = new Set(appNavigation.filter(navIsReleased).map(item => item.slug as string));
  const modules = access.flatMap(item => {
    const price = prices.find(entry => entry.module === item.module);
    return price && released.has(item.module) && (item.module !== 'ads' || adsEnabled) ? [{ ...item, priceCents: price.priceCents }] : [];
  });
  // Only the share of the limit and the price reach the page; what usage costs in dollars stays here.
  const extraUsage = EXTRA_USAGE_PERCENTS.map(percent => ({ percent, priceCents: extraUsagePriceCents(extraUsageMicro(percent, settings), settings) }));
  return <BillingPanel overview={overview} meter={meter} extraUsage={extraUsage} hasSubscription={subscriptions.some(item => item.status === 'ACTIVE')} returned={pagamento === 'concluido'} modules={modules} />;
}

export default officePage('/app/billing', BillingPage);
