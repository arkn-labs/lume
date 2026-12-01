import { notFound } from 'next/navigation';
import { AdminCanvas } from '@/components/admin/admin-canvas';
import { officePage } from '@/components/lume/canvas-leaf';
import { requirePlatformPage } from '@/lib/platform';
import { listPlatformClients, type PlatformClientRow } from '@/lib/admin-overview';
import { DataTable, SegmentedBar, StatusText } from '@/components/canvas/canvas-controls';
import { AdminBar, AdminBlock, AdminFooter, AdminGrid } from '@/components/admin/admin-blocks';
import { AdminFilterChip, AdminFilterMenu, AdminSearchInput } from '@/components/admin/admin-filters';
import { adminHref } from '@/components/admin/admin-href';
import { AdminMeta } from '@/components/admin/admin-meta';
import { formatUsd } from '@/lib/billing/usage-pricing';

export const metadata = { title: 'Clientes · Administração' };

const zone = 'America/Sao_Paulo';
const dayFormat = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: zone });
const fullDate = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: zone });
const whenFormat = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: zone });
const usdFormat = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
const brlFormat = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const percentFormat = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 });
const countFormat = new Intl.NumberFormat('pt-BR');
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? '';

const situations = [
  ['', 'Todos'],
  ['ativos', 'Ativos'],
  ['teste', 'Em teste'],
  ['inadimplente', 'Inadimplentes'],
  ['vencidos', 'Vencidos'],
] as const;
type Situation = (typeof situations)[number][0];

const sortOptions = [
  ['', 'Último uso'],
  ['nome', 'Nome (A–Z)'],
  ['limite', 'Maior uso do limite'],
  ['custo', 'Maior custo (30d)'],
  ['recentes', 'Cadastro mais recente'],
] as const;
type SortKey = (typeof sortOptions)[number][0];

function clientSituation(client: PlatformClientRow) {
  if (client.paymentFailed) return { tone: 'danger' as const, label: 'Pagamento pendente', detail: client.paidUntil ? `Pago até ${dayFormat.format(new Date(client.paidUntil))}` : 'Assinatura com falha' };
  if (client.planState === 'paid') return { tone: 'success' as const, label: 'Ativo', detail: client.paidUntil ? `Pago até ${dayFormat.format(new Date(client.paidUntil))}` : undefined };
  if (client.planState === 'trial') return { tone: 'lume' as const, label: 'Em teste', detail: `Teste até ${dayFormat.format(new Date(client.trialEndsAt))}` };
  return { tone: 'muted' as const, label: 'Vencido', detail: client.paidUntil ? `Venceu em ${fullDate.format(new Date(client.paidUntil))}` : `Teste encerrado em ${fullDate.format(new Date(client.trialEndsAt))}` };
}

function matchesSituation(client: PlatformClientRow, situation: Situation): boolean {
  if (situation === 'ativos') return client.planState === 'paid' && !client.paymentFailed;
  if (situation === 'teste') return client.planState === 'trial';
  if (situation === 'inadimplente') return client.paymentFailed;
  if (situation === 'vencidos') return client.planState === 'expired';
  return true;
}

function sortClients(list: PlatformClientRow[], sort: SortKey): PlatformClientRow[] {
  const copy = [...list];
  if (sort === 'nome') return copy.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  if (sort === 'limite') return copy.sort((a, b) => b.limitShare - a.limitShare || b.cost30dUsd - a.cost30dUsd);
  if (sort === 'custo') return copy.sort((a, b) => b.cost30dUsd - a.cost30dUsd || b.calls30d - a.calls30d);
  if (sort === 'recentes') return copy.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return copy.sort((a, b) => (b.lastUsedAt ? Date.parse(b.lastUsedAt) : 0) - (a.lastUsedAt ? Date.parse(a.lastUsedAt) : 0) || a.name.localeCompare(b.name, 'pt-BR'));
}

async function PlatformClientsPage({ searchParams }: PageProps<'/app/admin/clients'>) {
  const context = await requirePlatformPage();
  if (!context) notFound();
  const params = await searchParams;
  const situation: Situation = situations.find(([key]) => key === one(params.situacao))?.[0] ?? '';
  const sort: SortKey = sortOptions.find(([key]) => key === one(params.ordem))?.[0] ?? '';
  const query = one(params.q).slice(0, 120);

  const { clients, usdBrl } = await listPlatformClients(context.db);
  const counts = {
    '': clients.length,
    ativos: clients.filter((c) => c.planState === 'paid' && !c.paymentFailed).length,
    teste: clients.filter((c) => c.planState === 'trial').length,
    inadimplente: clients.filter((c) => c.paymentFailed).length,
    vencidos: clients.filter((c) => c.planState === 'expired').length,
  } satisfies Record<Situation, number>;

  const normalized = query.trim().toLowerCase();
  const filtered = sortClients(
    clients.filter((client) => {
      if (!matchesSituation(client, situation)) return false;
      if (!normalized) return true;
      return client.name.toLowerCase().includes(normalized)
        || (client.ownerName?.toLowerCase().includes(normalized) ?? false)
        || (client.ownerEmail?.toLowerCase().includes(normalized) ?? false);
    }),
    sort,
  );

  const current = { situacao: situation || undefined, ordem: sort || undefined, q: query.trim() || undefined };
  const href = (patch: Partial<typeof current>) => adminHref('/app/admin/clients', { ...current, ...patch });
  const currentSort = sortOptions.find(([key]) => key === sort) ?? sortOptions[0];

  return <>
    <AdminMeta title="Clientes" />
    <AdminGrid>
      <AdminBlock label="Escritórios">
        {clients.length > 0 && (
          <SegmentedBar
            label={`${counts.ativos} ativos, ${counts.inadimplente} inadimplentes, ${counts.teste} em teste, ${counts.vencidos} vencidos`}
            parts={[
              { value: counts.ativos, tone: 'success' },
              { value: counts.inadimplente, tone: 'danger' },
              { value: counts.teste, tone: 'lume' },
              { value: counts.vencidos, tone: 'muted' },
            ]} />
        )}
        <AdminBar label="Filtrar clientes" actions={<>
          <AdminSearchInput basePath="/app/admin/clients" params={current} initialValue={query} label="Procurar escritório ou advogado" />
          <AdminFilterMenu label={`Ordenar: ${currentSort[1]}`} active={sort !== ''}
            options={sortOptions.map(([key, label]) => ({ label, href: href({ ordem: key || undefined }), selected: sort === key }))} />
        </>}>
          {situations.map(([key, label]) => (
            <AdminFilterChip key={key || 'all'} pressed={situation === key} href={href({ situacao: key || undefined })}>
              {label} <span className="text-muted-foreground tabular-nums">{countFormat.format(counts[key])}</span>
            </AdminFilterChip>
          ))}
        </AdminBar>

        <DataTable label="Escritórios clientes" tall rows={filtered} rowKey={(client) => client.id}
          rowHref={(client) => `/app/admin/clients/${client.id}`}
          empty={normalized || situation ? 'Nenhum cliente encontrado com esses filtros.' : 'Nenhum escritório cadastrado.'}
          columns={[
            { header: 'Escritório', width: 'minmax(0, 1fr)', strong: true, cell: (client) => client.name,
              sub: (client) => [client.ownerName, client.ownerEmail].filter(Boolean).join(' · ') || `Desde ${fullDate.format(new Date(client.createdAt))}` },
            { header: 'Situação', width: '168px', cell: (client) => {
              const info = clientSituation(client);
              return <StatusText tone={info.tone}>{info.label}</StatusText>;
            }, sub: (client) => clientSituation(client).detail },
            { header: 'Limite atual', width: '132px', align: 'end', cell: (client) => (
              <StatusText tone={client.limitShare >= 1 ? 'danger' : client.limitShare >= 0.8 ? 'warning' : 'muted'}>
                {percentFormat.format(client.limitShare)}
              </StatusText>
            ), sub: (client) => `${formatUsd(client.usedMicro)} de ${formatUsd(client.limitMicro)}` },
            { header: 'Custo IA (30d)', width: '112px', align: 'end', phone: false, cell: (client) => usdFormat.format(client.cost30dUsd),
              sub: (client) => client.cost30dUsd > 0 ? brlFormat.format(client.cost30dUsd * usdBrl) : undefined },
            { header: 'Último uso', width: '104px', align: 'end', phone: false, cell: (client) => client.lastUsedAt
              ? whenFormat.format(new Date(client.lastUsedAt)).replace(',', '')
              : <span className="text-muted-foreground">Sem uso</span> },
          ]} />
        <AdminFooter>
          <span>{countFormat.format(filtered.length)} de {countFormat.format(clients.length)} {clients.length === 1 ? 'escritório' : 'escritórios'}.</span>
        </AdminFooter>
      </AdminBlock>
    </AdminGrid>
  </>;
}

export default officePage('/app/admin/clients', PlatformClientsPage, AdminCanvas);
