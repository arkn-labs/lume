import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AdminCanvas } from '@/components/admin/admin-canvas';
import { officePage } from '@/components/lume/canvas-leaf';
import { InfoIcon } from '@/components/ui/icons';
import { requirePlatformPage } from '@/lib/platform';
import { listOfficesForPlatform } from '@/lib/ai-connections-core';
import { platformFinance, type FinanceFilters } from '@/lib/billing/platform-billing';
import { PAYMENTS_PER_PAGE, formatMoney, paymentStatuses } from '@/components/platform-payments';
import { PlatformFinancePayments } from '@/components/platform-finance-payments';
import { AdminBar, AdminBlock, AdminBlockHead, AdminFooter, AdminGrid, AdminNote, AdminPages, AdminPanel, AdminStat, AdminStats, adminFooterLink } from '@/components/admin/admin-blocks';
import { AdminFilterMenu } from '@/components/admin/admin-filters';
import { periodDelta } from '@/components/admin/admin-format';
import { adminHref } from '@/components/admin/admin-href';
import { AdminMeta } from '@/components/admin/admin-meta';

export const metadata = { title: 'Receita · Administração' };

const periods = [{ value: 30, label: 'Últimos 30 dias' }, { value: 90, label: 'Últimos 90 dias' }, { value: 0, label: 'Todo o período' }] as const;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? '';

/** What the platform charged its clients: MRR, period totals with variation, and charges with actions. */
async function FinancePage({ searchParams }: PageProps<'/app/admin/finance'>) {
  const context = await requirePlatformPage();
  if (!context) notFound();
  const search = await searchParams;
  const offices = await listOfficesForPlatform(context.db);
  const status = one(search.status);
  const requestedOffice = one(search.office);
  const officeId = offices.some(office => office.id === requestedOffice) ? requestedOffice : '';
  const filters: FinanceFilters = {
    sandbox: one(search.environment) === 'sandbox',
    days: one(search.days) === '0' ? 0 : one(search.days) === '90' ? 90 : 30,
    status: Object.hasOwn(paymentStatuses, status) ? status : '',
    query: officeId ? '' : one(search.q).slice(0, 120),
    officeId,
    page: Math.floor(Math.max(1, Math.min(10000, Number(one(search.page)) || 1))),
  };
  const data = await platformFinance(filters);
  const current = {
    environment: filters.sandbox ? 'sandbox' : undefined,
    days: filters.days === 30 ? undefined : filters.days,
    status: filters.status || undefined,
    office: filters.officeId || undefined,
    q: filters.query || undefined,
  };
  const href = (patch: Partial<Record<keyof typeof current | 'page', string | number | undefined>>) => adminHref('/app/admin/finance', { ...current, ...patch });
  const period = periods.find(item => item.value === filters.days) ?? periods[0];
  const selectedOffice = offices.find(office => office.id === filters.officeId);
  const pages = Math.ceil(data.total / PAYMENTS_PER_PAGE);

  const net = data.summary.received - data.summary.refunded;
  const prevNet = data.previousSummary ? data.previousSummary.received - data.previousSummary.refunded : null;

  return <>
    <AdminMeta title="Receita" />
    <AdminGrid>
      <AdminPanel label="Resumo de receita e filtros">
        <AdminBar label="Filtrar cobranças" actions={selectedOffice && (
          <Link href={`/app/admin/clients/${selectedOffice.id}?aba=cobranca`} className={adminFooterLink}>Abrir cliente</Link>
        )}>
          <AdminFilterMenu label={`Cliente: ${selectedOffice?.name ?? (filters.query || 'Todos')}`} active={Boolean(selectedOffice || filters.query)} options={[
            { label: 'Todos', href: href({ office: undefined, q: undefined }), selected: !selectedOffice && !filters.query },
            ...offices.map(office => ({ label: office.name, href: href({ office: office.id, q: undefined }), selected: filters.officeId === office.id })),
          ]} />
          <AdminFilterMenu label={`Período: ${period.label}`} active={filters.days !== 30} options={periods.map(item => (
            { label: item.label, href: href({ days: item.value === 30 ? undefined : item.value }), selected: item === period }
          ))} />
          <AdminFilterMenu label={`Situação: ${filters.status ? paymentStatuses[filters.status as keyof typeof paymentStatuses] : 'Todas'}`} active={Boolean(filters.status)} options={[
            { label: 'Todas', href: href({ status: undefined }), selected: !filters.status },
            ...Object.entries(paymentStatuses).map(([key, label]) => ({ label, href: href({ status: key }), selected: filters.status === key })),
          ]} />
          <AdminFilterMenu label={`Ambiente: ${filters.sandbox ? 'Teste' : 'Produção'}`} active={filters.sandbox} options={[
            { label: 'Produção', href: href({ environment: undefined }), selected: !filters.sandbox },
            { label: 'Teste', href: href({ environment: 'sandbox' }), selected: filters.sandbox },
          ]} />
        </AdminBar>
        {filters.sandbox && <AdminNote icon={InfoIcon}>Pagamentos de teste, sem movimentação real.</AdminNote>}
        <AdminStats>
          <AdminStat label="MRR contratado" value={formatMoney(data.recurring.amount)}
            detail={`${data.recurring.count} ${data.recurring.count === 1 ? 'assinatura ativa' : 'assinaturas ativas'}`}
            delta={data.recurring.failing > 0 ? { text: `${data.recurring.failing} com pagamento pendente`, tone: 'danger' } : null} />
          <AdminStat label="Receita líquida" value={formatMoney(net)}
            delta={prevNet !== null ? periodDelta(net, prevNet) : null}
            detail={data.summary.refunded > 0 ? `${formatMoney(data.summary.refunded)} reembolsado` : 'Sem reembolsos no período'} />
          <AdminStat label="Recebido bruto" value={formatMoney(data.summary.received)}
            delta={data.previousSummary ? periodDelta(data.summary.received, data.previousSummary.received) : null} />
          <AdminStat label="Aguardando pagamento" value={formatMoney(data.summary.pending)}
            tone={data.summary.pending > 0 ? 'warning' : undefined} />
        </AdminStats>
        <AdminFooter>
          <span>Valores antes das taxas do Asaas. Preços dos módulos extras ficam em <Link href="/app/admin/settings?secao=precos" className={adminFooterLink}>Configurações → Preços</Link>.</span>
        </AdminFooter>
      </AdminPanel>

      <AdminBlock labelledBy="finance-charges">
        <AdminBlockHead id="finance-charges" title="Cobranças" />
        <PlatformFinancePayments payments={data.payments} />
        {pages > 1 && <AdminPages label="Páginas de cobranças" page={filters.page} pages={pages} summary={`${data.total} cobranças`} href={page => href({ page: page > 1 ? page : undefined })} />}
      </AdminBlock>
    </AdminGrid>
  </>;
}

export default officePage('/app/admin/finance', FinancePage, AdminCanvas);
