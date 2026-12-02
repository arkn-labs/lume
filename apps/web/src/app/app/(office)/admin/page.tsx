import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AdminCanvas } from '@/components/admin/admin-canvas';
import { officePage } from '@/components/lume/canvas-leaf';
import { requirePlatformPage } from '@/lib/platform';
import { platformAdminOverview } from '@/lib/admin-overview';
import { priorityLabels, statusLabels, type TicketPriority, type TicketStatus } from '@/lib/feedback-tickets-contract';
import { DataTable, SegmentedBar, StatusText, type StatusTone } from '@/components/canvas/canvas-controls';
import { AdminBlock, AdminBlockHead, AdminFooter, AdminGrid, AdminPanel, AdminStat, AdminStats, adminFooterLink } from '@/components/admin/admin-blocks';
import { periodDelta } from '@/components/admin/admin-format';
import { AdminMeta } from '@/components/admin/admin-meta';
import { formatMoney } from '@/components/platform-payments';
import { WarningCircleIcon } from '@/components/ui/icons';

export const metadata = { title: 'Início · Administração' };

const zone = 'America/Sao_Paulo';
const dayFormat = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: zone });
const shortDateTime = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: zone });
const countFormat = new Intl.NumberFormat('pt-BR');
const usdFormat = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
const percentFormat = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
const priorityTones: Record<TicketPriority, StatusTone> = { p0: 'danger', p1: 'warning', p2: 'muted', p3: 'muted' };
const statusTones: Record<TicketStatus, StatusTone> = { new: 'warning', in_progress: 'muted', resolved: 'success', dismissed: 'muted' };

type AlertItem = { key: string; tone: 'danger' | 'warning'; text: string; action: string; href: string };

async function AdminHomePage() {
  const context = await requirePlatformPage();
  if (!context) notFound();
  const data = await platformAdminOverview(context.db);
  const { counts, finance, ai, tickets } = data;

  const failureRate24h = ai.calls24h > 0 ? ai.failed24h / ai.calls24h : 0;
  const aiRevenueShare = finance.netRevenue30dCents > 0 ? ai.cost30dBrlCents / finance.netRevenue30dCents : null;
  const aiCostTone: StatusTone | undefined = aiRevenueShare !== null && aiRevenueShare >= 0.7 ? 'danger'
    : aiRevenueShare !== null && aiRevenueShare >= 0.4 ? 'warning' : undefined;

  const alerts: AlertItem[] = [];
  if (counts.paymentFailed > 0) {
    alerts.push({
      key: 'payment-failed', tone: 'danger',
      text: `${counts.paymentFailed} ${counts.paymentFailed === 1 ? 'assinatura com pagamento pendente' : 'assinaturas com pagamento pendente'}.`,
      action: 'Ver inadimplentes', href: '/app/admin/clients?situacao=inadimplente',
    });
  }
  if (tickets.p0 > 0 || tickets.security > 0) {
    const parts = [
      tickets.p0 > 0 && `${tickets.p0} P0`,
      tickets.security > 0 && `${tickets.security} com alerta de segurança`,
    ].filter(Boolean).join(' e ');
    alerts.push({
      key: 'tickets-urgent', tone: 'danger',
      text: `Suporte urgente em aberto: ${parts}.`,
      action: 'Abrir suporte', href: tickets.p0 > 0 ? '/app/admin/feedback?priority=p0' : '/app/admin/feedback',
    });
  }
  if (ai.brokenTasks.length > 0) {
    alerts.push({
      key: 'ai-broken', tone: 'danger',
      text: `${ai.brokenTasks.length} ${ai.brokenTasks.length === 1 ? 'tarefa de IA indisponível' : 'tarefas de IA indisponíveis'}: ${ai.brokenTasks.slice(0, 3).join(', ')}${ai.brokenTasks.length > 3 ? '…' : ''}.`,
      action: 'Corrigir em Configurações', href: '/app/admin/settings',
    });
  }
  if (counts.expiringTrials > 0) {
    alerts.push({
      key: 'expiring-trials', tone: 'warning',
      text: `${counts.expiringTrials} ${counts.expiringTrials === 1 ? 'teste grátis termina' : 'testes grátis terminam'} nos próximos 7 dias.`,
      action: 'Ver em teste', href: '/app/admin/clients?situacao=teste',
    });
  }
  if (ai.failed24h > 0) {
    alerts.push({
      key: 'ai-failures-24h', tone: failureRate24h >= 0.05 || ai.failed24h >= 10 ? 'danger' : 'warning',
      text: `${countFormat.format(ai.failed24h)} ${ai.failed24h === 1 ? 'falha de IA' : 'falhas de IA'} nas últimas 24h (${percentFormat.format(failureRate24h)} de ${countFormat.format(ai.calls24h)} chamadas).`,
      action: 'Ver falhas', href: '/app/admin/usage?secao=falhas&days=7',
    });
  }
  if (counts.nearLimit > 0) {
    alerts.push({
      key: 'near-limit', tone: 'warning',
      text: `${counts.nearLimit} ${counts.nearLimit === 1 ? 'cliente atingiu' : 'clientes atingiram'} 85% ou mais do limite atual.`,
      action: 'Ver limites', href: '/app/admin/clients?ordem=limite',
    });
  }

  const paidHealthy = Math.max(0, counts.paid - counts.paymentFailed);
  const portfolioSummary = [
    `${countFormat.format(counts.paid)} ${counts.paid === 1 ? 'ativo' : 'ativos'}`,
    `${countFormat.format(counts.trial)} em teste`,
    `${countFormat.format(counts.expired)} ${counts.expired === 1 ? 'vencido' : 'vencidos'}`,
  ].join(' · ');

  return <>
    <AdminMeta title="Início" />
    <AdminGrid>
      <AdminPanel labelledBy="admin-home-health">
        <AdminBlockHead id="admin-home-health" title="Estado da plataforma"
          sub={alerts.length === 0 ? 'Nenhum alerta crítico agora.' : `${alerts.length} ${alerts.length === 1 ? 'ponto pede atenção' : 'pontos pedem atenção'} agora.`} />

        {alerts.length === 0 ? (
          <p className="text-[13.5px]"><StatusText tone="success">Pagamentos, suporte e modelos de IA operando normalmente.</StatusText></p>
        ) : (
          <ul aria-label="Alertas da plataforma" className="flex flex-col gap-2">
            {alerts.map((alert) => (
              <li key={alert.key} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[13.5px]">
                <span className="flex min-w-0 items-start gap-2">
                  <WarningCircleIcon aria-hidden="true" className={alert.tone === 'danger' ? 'mt-0.5 size-4 shrink-0 text-destructive' : 'mt-0.5 size-4 shrink-0 text-warning'} />
                  <StatusText tone={alert.tone}>{alert.text}</StatusText>
                </span>
                <Link href={alert.href} className={adminFooterLink}>{alert.action}</Link>
              </li>
            ))}
          </ul>
        )}

        <div className="border-t border-border pt-5">
          <AdminStats>
            <AdminStat label="MRR contratado" value={formatMoney(finance.mrrCents)}
              detail={`${countFormat.format(finance.activeSubscriptions)} ${finance.activeSubscriptions === 1 ? 'assinatura ativa' : 'assinaturas ativas'}`}
              delta={finance.failingSubscriptions > 0 ? { text: `${finance.failingSubscriptions} com falha`, tone: 'danger' } : null} />
            <AdminStat label="Receita líquida (30d)" value={formatMoney(finance.netRevenue30dCents)}
              delta={periodDelta(finance.netRevenue30dCents, finance.netRevenuePrev30dCents)}
              detail={finance.pendingCents > 0 ? `${formatMoney(finance.pendingCents)} pendente` : undefined} />
            <AdminStat label="Custo de IA (30d)" value={formatMoney(ai.cost30dBrlCents)} tone={aiCostTone}
              delta={periodDelta(ai.cost30dUsd, ai.costPrev30dUsd, { invert: true })}
              detail={`${usdFormat.format(ai.cost30dUsd)}${aiRevenueShare !== null ? ` · ${percentFormat.format(aiRevenueShare)} da receita` : ''}`} />
            <AdminStat label="Clientes" value={countFormat.format(counts.total)} detail={portfolioSummary} />
          </AdminStats>
        </div>

        {counts.total > 0 && (
          <div className="flex flex-col gap-2">
            <SegmentedBar
              label={`Carteira de clientes: ${portfolioSummary}${counts.paymentFailed ? `, ${counts.paymentFailed} com pagamento pendente` : ''}`}
              parts={[
                { value: paidHealthy, tone: 'success' },
                { value: counts.paymentFailed, tone: 'danger' },
                { value: counts.trial, tone: 'lume' },
                { value: counts.expired, tone: 'muted' },
              ]} />
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-[12.5px]">
              <StatusText tone="success">{countFormat.format(paidHealthy)} {paidHealthy === 1 ? 'ativo em dia' : 'ativos em dia'}</StatusText>
              {counts.paymentFailed > 0 && <StatusText tone="danger">{countFormat.format(counts.paymentFailed)} inadimplentes</StatusText>}
              <StatusText tone="lume">{countFormat.format(counts.trial)} em teste</StatusText>
              <StatusText tone="muted">{countFormat.format(counts.expired)} {counts.expired === 1 ? 'vencido' : 'vencidos'}</StatusText>
            </div>
          </div>
        )}
      </AdminPanel>

      <AdminBlock half labelledBy="home-attention-clients">
        <AdminBlockHead id="home-attention-clients" title="Clientes em atenção"
          actions={<Link href="/app/admin/clients" className={adminFooterLink}>Ver todos</Link>} />
        <DataTable label="Clientes que pedem atenção" tall rows={data.attentionClients} rowKey={(client) => client.id}
          rowHref={(client) => `/app/admin/clients/${client.id}`}
          empty="Nenhum cliente inadimplente, com teste acabando ou próximo do limite."
          columns={[
            { header: 'Escritório', width: 'minmax(0, 1fr)', strong: true, cell: (client) => client.name,
              sub: (client) => client.ownerName ?? client.ownerEmail ?? undefined },
            { header: 'Motivo', width: '164px', cell: (client) => {
              if (client.paymentFailed) return <StatusText tone="danger">Pagamento pendente</StatusText>;
              if (client.limitShare >= 1) return <StatusText tone="danger">Limite atingido</StatusText>;
              if (client.limitShare >= 0.85) return <StatusText tone="warning">{percentFormat.format(client.limitShare)} do limite</StatusText>;
              return <StatusText tone="warning">Teste até {dayFormat.format(new Date(client.trialEndsAt))}</StatusText>;
            } },
            { header: 'IA (30d)', width: '78px', align: 'end', phone: false, cell: (client) => usdFormat.format(client.cost30dUsd) },
          ]} />
      </AdminBlock>

      <AdminBlock half labelledBy="home-support">
        <AdminBlockHead id="home-support" title="Suporte e operação"
          actions={<Link href="/app/admin/feedback" className={adminFooterLink}>Abrir suporte</Link>} />
        <DataTable label="Tickets abertos prioritários" tall rows={tickets.urgent} rowKey={(ticket) => ticket.id}
          rowHref={(ticket) => `/app/admin/feedback/${ticket.id}`}
          empty="Nenhum ticket aberto."
          columns={[
            { header: 'Prioridade', width: '74px', cell: (ticket) => (
              <StatusText tone={priorityTones[ticket.priority as TicketPriority] ?? 'muted'}>
                {priorityLabels[ticket.priority as TicketPriority] ?? ticket.priority}
              </StatusText>
            ) },
            { header: 'Relato', width: 'minmax(0, 1fr)', cell: (ticket) => `#${ticket.number} ${ticket.excerpt}`,
              sub: (ticket) => [ticket.officeName, shortDateTime.format(new Date(ticket.createdAt)).replace(',', ''), ticket.securityFlag && 'Segurança'].filter(Boolean).join(' · ') },
            { header: 'Situação', width: '96px', align: 'end', phone: false, cell: (ticket) => (
              <StatusText tone={statusTones[ticket.status as TicketStatus] ?? 'muted'}>
                {statusLabels[ticket.status as TicketStatus] ?? ticket.status}
              </StatusText>
            ) },
          ]} />
        <AdminFooter>
          <span>Últimas 24h: {countFormat.format(ai.calls24h)} chamadas de IA, {countFormat.format(ai.failed24h)} {ai.failed24h === 1 ? 'falha' : 'falhas'}.</span>
          <Link href="/app/admin/usage" className={adminFooterLink}>Abrir Uso e Justisia</Link>
        </AdminFooter>
      </AdminBlock>
    </AdminGrid>
  </>;
}

export default officePage('/app/admin', AdminHomePage, AdminCanvas);
