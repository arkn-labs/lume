import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AdminCanvas } from '@/components/admin/admin-canvas';
import { officePage } from '@/components/lume/canvas-leaf';
import { requirePlatformPage } from '@/lib/platform';
import { platformClientBilling } from '@/lib/billing/platform-billing';
import { BillingError } from '@/lib/billing/office-billing';
import { usageAdminOverview, usageSettings } from '@/lib/billing/usage';
import { formatUsd } from '@/lib/billing/usage-pricing';
import { moduleAccess, moduleHistory } from '@/lib/billing/modules';
import { usageSummary } from '@/lib/platform-usage';
import { platformTickets } from '@/lib/feedback-tickets';
import { listAgentTraces } from '@/lib/agent-traces';
import { listPlatformAudit } from '@/lib/audit';
import { auditDetails, platformAuditLabel } from '@/lib/audit-format';
import { traceStatusLabels } from '@/lib/agent-trace-format';
import { priorityLabels, statusLabels, type TicketPriority, type TicketStatus } from '@/lib/feedback-tickets-contract';
import { DataTable, StatusText, type StatusTone } from '@/components/canvas/canvas-controls';
import {
  AdminBlock, AdminBlockHead, AdminDetailHead, AdminFact, AdminFacts, AdminGrid, AdminPanel, AdminStat, AdminStats, AdminSubTabs, adminFooterLink,
} from '@/components/admin/admin-blocks';
import { elapsed, traceTone } from '@/components/admin/admin-format';
import { AdminMeta } from '@/components/admin/admin-meta';
import { LimitMeter } from '@/components/admin/usage-charts';
import { PlatformClientBilling } from '@/components/platform-client-billing';
import { PlatformClientUsage } from '@/components/platform-client-usage';
import { PlatformClientModules } from '@/components/platform-client-modules';
import { PlatformClientWhatsApp } from '@/components/platform-client-whatsapp';
import { PlatformPayments, formatDate } from '@/components/platform-payments';

export const metadata = { title: 'Cliente · Administração' };

const zone = 'America/Sao_Paulo';
const dayFormat = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: zone });
const whenFormat = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: zone });
const usdFormat = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
const brlFormat = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const percentFormat = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
const countFormat = new Intl.NumberFormat('pt-BR');
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? '';

const clientTabs = [
  ['', 'Resumo'],
  ['cobranca', 'Cobrança'],
  ['uso', 'Uso'],
  ['acessos', 'Acessos'],
  ['atividade', 'Atividade'],
] as const;
type ClientTab = (typeof clientTabs)[number][0];

const priorityTones: Record<TicketPriority, StatusTone> = { p0: 'danger', p1: 'warning', p2: 'muted', p3: 'muted' };
const statusTones: Record<TicketStatus, StatusTone> = { new: 'warning', in_progress: 'muted', resolved: 'success', dismissed: 'muted' };

/** One client office: Resumo, Cobrança, Uso, Acessos (módulos + WhatsApp) and Atividade (tickets, execuções, auditoria). */
async function ClientPage({ params, searchParams }: PageProps<'/app/admin/clients/[officeId]'>) {
  const context = await requirePlatformPage();
  if (!context) notFound();
  const { officeId } = await params;
  const search = await searchParams;
  const tab: ClientTab = clientTabs.find(([key]) => key === one(search.aba))?.[0] ?? '';
  const page = Math.max(1, Math.min(10000, Math.floor(Number(one(search.page)) || 1)));

  const data = await platformClientBilling(officeId, tab === 'cobranca' ? page : 1).catch(error => {
    if (error instanceof BillingError && error.status === 404) notFound();
    throw error;
  });

  const owner = data.members[0];
  const failing = data.subscriptions.some(item => item.status === 'ACTIVE' && item.paymentFailed);
  const planBadge: { tone: StatusTone; label: string; detail: string } = failing
    ? { tone: 'danger', label: 'Pagamento pendente', detail: data.overview.paidUntil ? `Pago até ${formatDate(data.overview.paidUntil)}` : 'Assinatura com cobrança em aberto' }
    : data.access.state === 'paid'
      ? { tone: 'success', label: 'Ativo', detail: data.overview.paidUntil ? `Pago até ${formatDate(data.overview.paidUntil)}` : 'Plano ativo' }
      : data.access.state === 'trial'
        ? { tone: 'lume', label: 'Em teste', detail: `Teste até ${formatDate(data.access.trialEndsAt)}` }
        : { tone: 'muted', label: 'Vencido', detail: data.overview.paidUntil ? `Venceu em ${formatDate(data.overview.paidUntil)}` : `Teste encerrado em ${formatDate(data.access.trialEndsAt)}` };

  const tabHref = (key: ClientTab) => key ? `/app/admin/clients/${officeId}?aba=${key}` : `/app/admin/clients/${officeId}`;

  // Fetch only what the active sub-tab needs.
  const [usage, settings, usage30d, access, history, tickets, traces, audit] = await Promise.all([
    tab === '' || tab === 'uso' ? usageAdminOverview(officeId, tab === 'uso' ? 20 : 5) : null,
    tab === '' ? usageSettings() : null,
    tab === '' ? usageSummary(context.db, { days: 30, officeId }) : null,
    tab === '' || tab === 'acessos' ? moduleAccess(officeId) : null,
    tab === 'acessos' ? moduleHistory(officeId) : null,
    tab === '' || tab === 'atividade' ? platformTickets(context.user.id, { officeId, status: tab === '' ? '' : 'all' }, context.db) : null,
    tab === 'atividade' ? listAgentTraces(context.db, { officeId, limit: 15 }) : null,
    tab === 'atividade' ? listPlatformAudit(context.db, { officeId, limit: 25 }) : null,
  ]);

  const share = usage ? (usage.limitMicro > 0 ? usage.usedMicro / usage.limitMicro : usage.usedMicro > 0 ? 1 : 0) : 0;
  const openModules = access ? access.filter(item => item.open) : [];

  return <>
    <AdminMeta title={data.office.name} />
    <AdminDetailHead
      back={{ href: '/app/admin/clients', label: 'Voltar para clientes' }}
      title={data.office.name}
      sub={[owner?.name, owner?.email, `Cliente desde ${formatDate(data.office.createdAt)}`].filter(Boolean).join(' · ')}
      actions={<StatusText tone={planBadge.tone} className="text-[13.5px]">{planBadge.label} · {planBadge.detail}</StatusText>}
    />
    <div className="-mt-4 mb-6 md:-mt-8 md:mb-8">
      <AdminSubTabs label="Seções do cliente" tabs={clientTabs.map(([key, label]) => ({
        key: key || 'resumo', label, href: tabHref(key), active: tab === key,
      }))} />
    </div>

    {tab === '' && usage && settings && usage30d && access && tickets && (
      <AdminGrid>
        <AdminPanel labelledBy="client-summary">
          <AdminBlockHead id="client-summary" level={3} title="Resumo do cliente"
            actions={<>
              <Link href={tabHref('cobranca')} className={adminFooterLink}>Gerar cobrança</Link>
              <Link href={tabHref('uso')} className={adminFooterLink}>Adicionar uso extra</Link>
            </>} />
          <AdminStats>
            <AdminStat label="Plano Justisia" value={planBadge.label} tone={planBadge.tone} detail={planBadge.detail} />
            <AdminStat label="Limite usado" value={percentFormat.format(share)}
              tone={share >= 1 ? 'danger' : share >= 0.8 ? 'warning' : undefined}
              detail={`${formatUsd(usage.usedMicro)} de ${formatUsd(usage.limitMicro)}`} />
            <AdminStat label="Custo de IA (30d)" value={usdFormat.format(usage30d.costUsd)}
              detail={`${brlFormat.format(usage30d.costUsd * settings.usdBrl)} · ${countFormat.format(usage30d.calls)} chamadas`} />
            <AdminStat label="Módulos extras" value={openModules.length ? `${openModules.length} ${openModules.length === 1 ? 'ativo' : 'ativos'}` : 'Nenhum'}
              detail={openModules.length ? openModules.map(item => item.label).join(', ') : 'Apenas o plano base'} />
          </AdminStats>
          <div className="flex flex-col gap-2">
            <LimitMeter used={share} label="Limite usado na janela atual" />
            <AdminFacts>
              <AdminFact label="Janela">{usage.window.kind === 'plan' ? `Mês do plano, renova em ${dayFormat.format(new Date(usage.window.end))}` : 'Uso inicial (antes do plano)'}</AdminFact>
              <AdminFact label="Uso extra">{formatUsd(usage.extraMicro)}</AdminFact>
              <AdminFact label="Assinatura">{data.subscriptions.some(item => item.status === 'ACTIVE') ? (failing ? <StatusText tone="danger">Ativa com falha</StatusText> : <StatusText tone="success">Ativa</StatusText>) : 'Sem assinatura recorrente'}</AdminFact>
            </AdminFacts>
          </div>
        </AdminPanel>

        <AdminBlock half labelledBy="client-recent-payments">
          <AdminBlockHead id="client-recent-payments" level={3} title="Últimas cobranças"
            actions={<Link href={tabHref('cobranca')} className={adminFooterLink}>Ver cobrança</Link>} />
          <PlatformPayments payments={data.payments.slice(0, 5)} />
        </AdminBlock>

        <AdminBlock half labelledBy="client-open-tickets">
          <AdminBlockHead id="client-open-tickets" level={3} title="Tickets abertos"
            actions={<Link href={tabHref('atividade')} className={adminFooterLink}>Ver atividade</Link>} />
          <DataTable label="Tickets abertos do cliente" tall rows={tickets.tickets.slice(0, 5)} rowKey={ticket => ticket.id}
            rowHref={ticket => `/app/admin/feedback/${ticket.id}`} empty="Nenhum ticket aberto para este cliente."
            columns={[
              { header: 'Prioridade', width: '74px', cell: ticket => <StatusText tone={priorityTones[ticket.priority]}>{priorityLabels[ticket.priority]}</StatusText> },
              { header: 'Relato', width: 'minmax(0, 1fr)', cell: ticket => `#${ticket.number} ${ticket.excerpt}`,
                sub: ticket => whenFormat.format(new Date(ticket.createdAt)).replace(',', '') },
              { header: 'Situação', width: '96px', align: 'end', phone: false, cell: ticket => <StatusText tone={statusTones[ticket.status]}>{statusLabels[ticket.status]}</StatusText> },
            ]} />
        </AdminBlock>
      </AdminGrid>
    )}

    {tab === 'cobranca' && <PlatformClientBilling data={data} />}

    {tab === 'uso' && usage && (
      <AdminGrid>
        <PlatformClientUsage officeId={officeId} usage={usage} />
      </AdminGrid>
    )}

    {tab === 'acessos' && access && history && (
      <AdminGrid>
        <PlatformClientModules officeId={officeId} access={access} history={history} />
        <PlatformClientWhatsApp key={officeId} officeId={officeId} />
      </AdminGrid>
    )}

    {tab === 'atividade' && tickets && traces && audit && (
      <AdminGrid>
        <AdminBlock labelledBy="client-tickets">
          <AdminBlockHead id="client-tickets" level={3} title="Tickets de suporte"
            actions={<Link href={`/app/admin/feedback?officeId=${officeId}&status=all`} className={adminFooterLink}>Abrir no Suporte</Link>} />
          <DataTable label="Tickets do cliente" tall rows={tickets.tickets.slice(0, 15)} rowKey={ticket => ticket.id}
            rowHref={ticket => `/app/admin/feedback/${ticket.id}`} empty="Nenhum ticket enviado por este cliente."
            columns={[
              { header: 'Número', width: '56px', cell: ticket => `#${ticket.number}` },
              { header: 'Prioridade', width: '88px', cell: ticket => <StatusText tone={priorityTones[ticket.priority]}>{priorityLabels[ticket.priority]}</StatusText> },
              { header: 'Relato', width: 'minmax(0, 1fr)', cell: ticket => ticket.excerpt,
                sub: ticket => whenFormat.format(new Date(ticket.createdAt)).replace(',', '') },
              { header: 'Situação', width: '96px', align: 'end', cell: ticket => <StatusText tone={statusTones[ticket.status]}>{statusLabels[ticket.status]}</StatusText> },
            ]} />
        </AdminBlock>

        <AdminBlock labelledBy="client-traces">
          <AdminBlockHead id="client-traces" level={3} title="Execuções recentes da Justisia"
            actions={<Link href={`/app/admin/usage?office=${officeId}&secao=execucoes`} className={adminFooterLink}>Ver todas em Uso e Justisia</Link>} />
          <DataTable label="Execuções da Justisia deste cliente" tall rows={traces} rowKey={trace => trace.id}
            rowHref={trace => `/app/admin/traces/${trace.id}`} empty="Nenhuma execução recente registrada."
            columns={[
              { header: 'Início', width: '96px', cell: trace => whenFormat.format(new Date(trace.startedAt)).replace(',', '') },
              { header: 'Modelo', width: 'minmax(0, 1fr)', mono: true, cell: trace => trace.modelId, sub: trace => trace.error ?? undefined },
              { header: 'Resultado', width: '160px', cell: trace => <StatusText tone={traceTone(trace.status)}>{traceStatusLabels[trace.status] ?? trace.status}</StatusText> },
              { header: 'Duração', width: '68px', align: 'end', cell: trace => elapsed(trace.startedAt, trace.finishedAt) },
            ]} />
        </AdminBlock>

        <AdminBlock labelledBy="client-audit">
          <AdminBlockHead id="client-audit" level={3} title="Auditoria da plataforma"
            actions={<Link href={`/app/admin/settings?secao=auditoria&office=${officeId}`} className={adminFooterLink}>Abrir auditoria completa</Link>} />
          <DataTable label="Auditoria deste cliente" tall rows={audit.entries} rowKey={entry => entry.id}
            empty="Nenhum registro de auditoria para este cliente."
            columns={[
              { header: 'Ação', width: 'minmax(0, 1fr)', strong: true, cell: entry => platformAuditLabel(entry.action), sub: entry => auditDetails(entry.details) },
              { header: 'Quem', width: '180px', phone: false, cell: entry => entry.actorName ?? 'Pessoa removida' },
              { header: 'Quando', width: '96px', align: 'end', cell: entry => whenFormat.format(new Date(entry.createdAt)).replace(',', '') },
            ]} />
        </AdminBlock>
      </AdminGrid>
    )}
  </>;
}

export default officePage('/app/admin/clients/[officeId]', ClientPage, AdminCanvas);
