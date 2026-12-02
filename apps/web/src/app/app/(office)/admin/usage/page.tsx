import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AdminCanvas } from '@/components/admin/admin-canvas';
import { officePage } from '@/components/lume/canvas-leaf';
import { requirePlatformPage } from '@/lib/platform';
import { listOfficesForPlatform } from '@/lib/ai-connections-core';
import { AI_TASK_DEFINITIONS, isAiTaskKey } from '@/lib/ai-tasks';
import { traceStatusLabels } from '@/lib/agent-trace-format';
import { listAgentTraces } from '@/lib/agent-traces';
import { formatUsd, MICRO } from '@/lib/billing/usage-pricing';
import { usageSettings, usageStatus, type UsageStatus } from '@/lib/billing/usage';
import {
  recentUsageErrors, USAGE_PERIODS, usageByDay, usageByFeature, usageByOffice, usageByTask, usageByTool, usageErrorGroups, usageSummary, usageSummaryPrevious,
  type UsageError, type UsageErrorSource, type UsageFeature, type UsageFilters, type UsagePeriod,
} from '@/lib/platform-usage';
import { DataTable, StatusText } from '@/components/canvas/canvas-controls';
import { InfoHint } from '@/components/ui/info-hint';
import {
  AdminBar, AdminBlock, AdminBlockHead, AdminFact, AdminFacts, AdminFooter, AdminGrid, AdminNote, AdminPanel, AdminStat, AdminStats, AdminSubTabs,
  adminFooterLink, adminLink,
} from '@/components/admin/admin-blocks';
import { AdminFilterChip, AdminFilterMenu } from '@/components/admin/admin-filters';
import { adminHref } from '@/components/admin/admin-href';
import { AdminMeta } from '@/components/admin/admin-meta';
import { elapsed, periodDelta, traceTone } from '@/components/admin/admin-format';
import { BarList, DailyColumns, LimitMeter } from '@/components/admin/usage-charts';

export const metadata = { title: 'Uso e Justisia · Administração' };

const zone = 'America/Sao_Paulo';
const whenFormat = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: zone });
const fullFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'medium', timeZone: zone });
const dayFormat = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: zone });
const countFormat = new Intl.NumberFormat('pt-BR');
const compactFormat = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
const usdFormat = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
const brlFormat = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const percentFormat = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? '';
const plural = (count: number, singular: string, many: string) => `${countFormat.format(count)} ${count === 1 ? singular : many}`;

/** Sub-tabs of Uso e Justisia: real section navigation, visually distinct from filters. */
const sections = [['', 'Custos e adoção'], ['execucoes', 'Execuções'], ['falhas', 'Falhas']] as const;
type Section = (typeof sections)[number][0];
const traceFilters = [['', 'Todas'], ['failed', 'Com falha'], ['halted', 'Interrompidas'], ['running', 'Em andamento']] as const;

const featureLabels: Record<UsageFeature, string> = {
  lume: 'Conversas com a Justisia', vault: 'Documentos enviados ao Cofre', research: 'Pesquisas de jurisprudência',
  agenda: 'Tarefas e compromissos', artifacts: 'Peças e documentos da Justisia', runs: 'Cronologias e minutas',
  casePages: 'Notas de caso', calc: 'Cálculos jurídicos', feeQuotes: 'Propostas de honorários',
  signatures: 'Pedidos de assinatura', portal: 'Portal do cliente',
};
const sourceLabels: Record<UsageErrorSource, string> = { ai: 'IA', lume: 'Justisia', vault: 'Cofre', research: 'Pesquisa', run: 'Cronologia ou minuta' };
const runKinds: Record<string, string> = { chronology: 'Cronologia', draft: 'Minuta' };
const researchKinds: Record<string, string> = { topic: 'Busca por tema', identifier: 'Busca por número', document: 'Busca a partir de peça' };

const taskLabel = (task: string) => isAiTaskKey(task) ? AI_TASK_DEFINITIONS[task].label : task;
const tokens = (value: number) => <span title={`${countFormat.format(value)} tokens`}>{compactFormat.format(value)}</span>;
const when = (value: string) => <time dateTime={new Date(value).toISOString()} title={fullFormat.format(new Date(value))}>{whenFormat.format(new Date(value)).replace(',', '')}</time>;
const limitShare = (status: UsageStatus) => status.limitMicro > 0 ? status.usedMicro / status.limitMicro : status.usedMicro > 0 ? 1 : 0;

function errorSubject(source: UsageErrorSource, subject: string | null) {
  if (!subject) return sourceLabels[source];
  if (source === 'ai') return taskLabel(subject);
  if (source === 'lume') return traceStatusLabels[subject] ?? subject;
  if (source === 'run') return runKinds[subject] ?? subject;
  if (source === 'research') return researchKinds[subject] ?? subject;
  return subject;
}

/** Platform observability: AI cost and adoption, Justisia executions, and failures. Only runs queries for the active sub-tab. */
async function PlatformUsagePage({ searchParams }: PageProps<'/app/admin/usage'>) {
  const context = await requirePlatformPage();
  if (!context) notFound();
  const search = await searchParams;
  const offices = await listOfficesForPlatform(context.db);
  const requestedDays = Number(one(search.days));
  const filters: UsageFilters = {
    days: USAGE_PERIODS.includes(requestedDays as UsagePeriod) ? requestedDays as UsagePeriod : 30,
    officeId: offices.some(office => office.id === one(search.office)) ? one(search.office) : null,
  };
  const section: Section = sections.find(([slug]) => slug === one(search.secao))?.[0] ?? '';
  const traceStatus = traceFilters.find(([slug]) => slug === one(search.status))?.[0] ?? '';
  const current = {
    office: filters.officeId ?? undefined,
    days: filters.days === 30 ? undefined : filters.days,
    secao: section || undefined,
    status: section === 'execucoes' && traceStatus ? traceStatus : undefined,
  };
  const href = (patch: Partial<Record<keyof typeof current, string | number | undefined>>) => adminHref('/app/admin/usage', { ...current, ...patch });
  const officeName = offices.find(office => office.id === filters.officeId)?.name;

  // Fetch only what the active sub-tab actually renders.
  const [overviewData, traces, failureData] = await Promise.all([
    section === ''
      ? Promise.all([
          usageSummary(context.db, filters),
          usageSummaryPrevious(context.db, filters),
          usageByDay(context.db, filters),
          filters.officeId ? Promise.resolve([]) : usageByOffice(context.db, filters),
          usageByTask(context.db, filters),
          usageByFeature(context.db, filters),
          usageByTool(context.db, filters),
          usageSettings(),
        ]).then(async ([summary, previous, daily, officeRows, tasks, features, tools, settings]) => {
          const limitIds = filters.officeId ? [filters.officeId] : officeRows.map(row => row.officeId);
          const limits = new Map(await Promise.all(limitIds.map(async id => [id, await usageStatus(id)] as const)));
          return { summary, previous, daily, officeRows, tasks, features, tools, settings, limits };
        })
      : null,
    section === 'execucoes'
      ? listAgentTraces(context.db, { status: traceStatus, officeId: filters.officeId, days: filters.days, limit: 100 })
      : null,
    section === 'falhas'
      ? Promise.all([usageSummary(context.db, filters), usageErrorGroups(context.db, filters), recentUsageErrors(context.db, filters)])
          .then(([summary, errorGroups, errors]) => ({ summary, errorGroups, errors }))
      : null,
  ]);

  const filterBar = (
    <AdminBar label="Filtrar uso" actions={filters.officeId && (
      <Link href={`/app/admin/clients/${filters.officeId}?aba=uso`} className={adminFooterLink}>Abrir cliente</Link>
    )}>
      <AdminFilterMenu label={`Cliente: ${officeName ?? 'Todos'}`} active={Boolean(filters.officeId)} options={[
        { label: 'Todos', href: href({ office: undefined }), selected: !filters.officeId },
        ...offices.map(office => ({ label: office.name, href: href({ office: office.id }), selected: filters.officeId === office.id })),
      ]} />
      <AdminFilterMenu label={`Período: últimos ${filters.days} dias`} active={filters.days !== 30} options={USAGE_PERIODS.map(days => (
        { label: `Últimos ${days} dias`, href: href({ days: days === 30 ? undefined : days }), selected: filters.days === days }
      ))} />
    </AdminBar>
  );

  return <>
    <AdminMeta title="Uso e Justisia" />
    <div className="mb-6">
      <AdminSubTabs label="Seções de Uso e Justisia" tabs={sections.map(([slug, label]) => ({
        key: slug || 'custos', label, href: href({ secao: slug || undefined, status: undefined }), active: section === slug,
      }))} />
    </div>

    <AdminGrid>
      {section === '' && overviewData && (() => {
        const { summary, previous, daily, officeRows, tasks, features, tools, settings, limits } = overviewData;
        const failureRate = summary.calls ? summary.failed / summary.calls : 0;
        const prevFailureRate = previous.calls ? previous.failed / previous.calls : 0;
        const planUsd = settings.planUsageMicro / MICRO;
        const activeDays = daily.filter(day => day.calls > 0).length;
        const officeLimit = filters.officeId ? limits.get(filters.officeId) : undefined;
        const failTone = failureRate >= 0.05 ? 'danger' as const : failureRate >= 0.02 ? 'warning' as const : undefined;

        return <>
          <AdminPanel label="Resumo de custos e filtros">
            {filterBar}
            <AdminStats>
              <AdminStat label="Custo estimado" value={usdFormat.format(summary.costUsd)}
                delta={periodDelta(summary.costUsd, previous.costUsd, { invert: true })}
                detail={brlFormat.format(summary.costUsd * settings.usdBrl)} />
              <AdminStat label={<span className="inline-flex items-center gap-1">Cobrado dos limites <InfoHint about="o valor cobrado dos limites">Parcela descontada da cota mensal dos clientes. Administradores da plataforma são isentos, mas o custo deles continua em Custo estimado.</InfoHint></span>}
                value={usdFormat.format(summary.chargedMicro / MICRO)}
                delta={periodDelta(summary.chargedMicro, previous.chargedMicro, { invert: true })} />
              <AdminStat label="Chamadas de IA" value={countFormat.format(summary.calls)}
                delta={periodDelta(summary.calls, previous.calls)} />
              <AdminStat label="Taxa de falha" value={percentFormat.format(failureRate)} tone={failTone}
                delta={periodDelta(failureRate, prevFailureRate, { invert: true })}
                detail={summary.failed > 0 ? plural(summary.failed, 'falha', 'falhas') : undefined} />
              {!filters.officeId && (
                <AdminStat label="Clientes ativos" value={countFormat.format(summary.offices)}
                  delta={periodDelta(summary.offices, previous.offices)} />
              )}
            </AdminStats>
            <AdminFooter>
              <span>{tokens(summary.inputTokens)} tokens de entrada ({compactFormat.format(summary.cachedTokens)} do cache) e {tokens(summary.outputTokens)} de saída.</span>
            </AdminFooter>
          </AdminPanel>

          <AdminBlock labelledBy="usage-daily">
            <AdminBlockHead id="usage-daily" title="Custo de IA por dia"
              sub={summary.calls
                ? `${usdFormat.format(summary.costUsd)} em ${plural(activeDays, 'dia com uso', 'dias com uso')}, média de ${usdFormat.format(summary.costUsd / filters.days)} por dia.`
                : 'Nenhuma chamada de IA no período.'} />
            <DailyColumns label="Custo de IA por dia" formatTick="usd" points={daily.map(day => ({
              day: day.day, value: day.costUsd, display: usdFormat.format(day.costUsd),
              detail: `${plural(day.calls, 'chamada', 'chamadas')}${day.failed ? `, ${plural(day.failed, 'falha', 'falhas')}` : ''}`,
            }))} />
          </AdminBlock>

          {officeLimit ? (
            <AdminBlock half labelledBy="usage-limit">
              <AdminBlockHead id="usage-limit" title="Limite do cliente"
                sub={officeLimit.window.kind === 'plan' ? `Mês do plano, renova em ${dayFormat.format(new Date(officeLimit.window.end))}.` : 'Uso inicial, antes de assinar o plano.'}
                actions={<Link href={`/app/admin/clients/${filters.officeId}?aba=uso`} className={adminFooterLink}>Gerenciar limite</Link>} />
              <LimitMeter used={limitShare(officeLimit)} label="Limite usado na janela atual" />
              <AdminFacts>
                <AdminFact label="Janela">{officeLimit.window.kind === 'plan' ? `Mês do plano até ${dayFormat.format(new Date(officeLimit.window.end))}` : 'Uso inicial (antes do plano)'}</AdminFact>
                <AdminFact label="Limite usado">
                  <StatusText tone={limitShare(officeLimit) >= 1 ? 'danger' : limitShare(officeLimit) >= 0.8 ? 'warning' : 'muted'}>
                    {percentFormat.format(limitShare(officeLimit))}
                  </StatusText>
                </AdminFact>
                <AdminFact label="Custo na janela">{formatUsd(officeLimit.usedMicro)} de {formatUsd(officeLimit.limitMicro)}</AdminFact>
                <AdminFact label="Uso extra">{formatUsd(officeLimit.extraMicro)}</AdminFact>
              </AdminFacts>
            </AdminBlock>
          ) : (
            <AdminBlock half labelledBy="usage-offices">
              <AdminBlockHead id="usage-offices" title="Custo por cliente"
                sub={`Custo no período e limite usado na janela atual. O plano inclui ${usdFormat.format(planUsd)} (${brlFormat.format(planUsd * settings.usdBrl)}) por mês.`} />
              <BarList label="Custo de IA por cliente" empty="Nenhuma chamada de IA no período." rows={officeRows.map(row => {
                const status = limits.get(row.officeId);
                return {
                  key: row.officeId, label: row.officeName ?? 'Escritório removido', value: row.costUsd, display: usdFormat.format(row.costUsd),
                  href: href({ office: row.officeId }),
                  sub: [plural(row.calls, 'chamada', 'chamadas'), status && `${percentFormat.format(limitShare(status))} do limite usado`].filter(Boolean).join(', '),
                };
              })} />
            </AdminBlock>
          )}

          <AdminBlock half labelledBy="usage-tasks">
            <AdminBlockHead id="usage-tasks" title="Custo por tarefa" sub="Tarefas configuradas em Configurações → IA e conexões." />
            <BarList label="Custo de IA por tarefa" empty="Nenhuma chamada de IA no período." rows={[...tasks].sort((a, b) => b.costUsd - a.costUsd).map(row => ({
              key: row.task, label: taskLabel(row.task), value: row.costUsd, display: usdFormat.format(row.costUsd),
              sub: [plural(row.calls, 'chamada', 'chamadas'), `${compactFormat.format(row.inputTokens + row.outputTokens)} tokens`, row.failed && plural(row.failed, 'falha', 'falhas')].filter(Boolean).join(', '),
            }))} />
          </AdminBlock>

          <AdminBlock half labelledBy="usage-features">
            <AdminBlockHead id="usage-features" title="Adoção de recursos" sub="Registros criados no período em cada módulo do produto." />
            <BarList label="Uso por recurso" empty="Nenhum recurso usado no período." rows={features.filter(row => row.uses > 0).map(row => ({
              key: row.feature, label: featureLabels[row.feature], value: row.uses, display: countFormat.format(row.uses), sub: plural(row.people, 'escritório', 'escritórios'),
            }))} />
          </AdminBlock>

          <AdminBlock half labelledBy="usage-tools">
            <AdminBlockHead id="usage-tools" title="Ferramentas da Justisia" sub="Quantas vezes a Justisia chamou cada ferramenta." />
            <BarList label="Ferramentas da Justisia mais chamadas" empty="Nenhuma ferramenta chamada no período." rows={tools.slice(0, 10).map(row => ({
              key: row.tool, label: row.tool, value: row.calls, display: countFormat.format(row.calls), sub: plural(row.people, 'escritório', 'escritórios'),
            }))} />
            {filters.days > 30 && <AdminFooter>Execuções da Justisia são retidas por 30 dias; períodos maiores exibem os últimos 30.</AdminFooter>}
          </AdminBlock>
        </>;
      })()}

      {section === 'execucoes' && traces && (
        <AdminBlock labelledBy="usage-traces">
          {filterBar}
          <AdminBlockHead id="usage-traces" title="Execuções da Justisia" sub="As 100 conversas mais recentes do período. Abra uma para inspecionar etapas e ferramentas." />
          <AdminNote>Estes registros podem conter dados de clientes. Abra apenas o necessário para depurar.</AdminNote>
          <AdminBar label="Filtrar resultado das execuções">
            {traceFilters.map(([value, label]) => (
              <AdminFilterChip key={value || 'all'} pressed={traceStatus === value} href={href({ status: value || undefined })}>{label}</AdminFilterChip>
            ))}
          </AdminBar>
          <DataTable label="Execuções da Justisia" tall rows={traces} rowKey={trace => trace.id} rowHref={trace => `/app/admin/traces/${trace.id}`}
            empty={`Nenhuma execução no período${traceStatus ? ' com este filtro' : ''}.`} columns={[
              { header: 'Início', width: '96px', cell: trace => when(trace.startedAt) },
              { header: 'Escritório', width: 'minmax(0, 1fr)', strong: true, cell: trace => trace.officeName, sub: trace => trace.userEmail },
              { header: 'Modelo', width: '116px', mono: true, phone: false, cell: trace => trace.modelId },
              { header: 'Resultado', width: '188px', cell: trace => <StatusText tone={traceTone(trace.status)}>{traceStatusLabels[trace.status] ?? trace.status}</StatusText>,
                sub: trace => trace.error ?? undefined },
              { header: 'Etapas', width: '52px', align: 'end', phone: false, cell: trace => trace.steps },
              { header: 'Ferramentas', width: '84px', align: 'end', phone: false, cell: trace => trace.toolCalls },
              { header: 'Duração', width: '64px', align: 'end', cell: trace => elapsed(trace.startedAt, trace.finishedAt) },
            ]} />
          {filters.days > 30 && <AdminFooter>Execuções da Justisia são retidas por 30 dias.</AdminFooter>}
        </AdminBlock>
      )}

      {section === 'falhas' && failureData && (() => {
        const { summary, errorGroups, errors } = failureData;
        const failureRate = summary.calls ? summary.failed / summary.calls : 0;
        return <>
          <AdminBlock labelledBy="usage-error-groups">
            {filterBar}
            <AdminBlockHead id="usage-error-groups" title="Falhas por origem"
              sub={`${plural(summary.failed, 'chamada de IA falhou', 'chamadas de IA falharam')} no período (${percentFormat.format(failureRate)}).`} />
            <BarList label="Falhas agrupadas por origem" empty="Nenhuma falha registrada no período." rows={errorGroups.map(row => ({
              key: `${row.source}:${row.subject ?? ''}:${row.detail ?? ''}`, label: `${sourceLabels[row.source]}: ${errorSubject(row.source, row.subject)}`,
              value: row.count, display: countFormat.format(row.count),
              sub: [row.detail, plural(row.people, 'escritório', 'escritórios'), `última em ${whenFormat.format(new Date(row.lastAt)).replace(',', '')}`].filter(Boolean).join(', '),
            }))} />
          </AdminBlock>

          <AdminBlock labelledBy="usage-errors">
            <AdminBlockHead id="usage-errors" title="Falhas recentes" sub="As 50 ocorrências mais recentes. Falhas da Justisia abrem a execução." />
            <DataTable<UsageError> label="Falhas recentes" tall rows={errors} rowKey={row => `${row.source}:${row.id}`}
              empty="Nenhuma falha registrada no período." columns={[
                { header: 'Quando', width: '96px', cell: row => when(row.at) },
                { header: 'Falha', width: 'minmax(0, 1fr)', strong: true, sub: row => row.detail ?? undefined, cell: row => row.traceId
                  ? <Link href={`/app/admin/traces/${row.traceId}`} className={adminLink}>{errorSubject(row.source, row.subject)}</Link>
                  : errorSubject(row.source, row.subject) },
                { header: 'Origem', width: '150px', cell: row => <StatusText tone={row.source === 'lume' ? 'lume' : 'muted'}>{sourceLabels[row.source]}</StatusText> },
                { header: 'Cliente', width: '220px', cell: row => (
                  <Link href={`/app/admin/clients/${row.officeId}`} className={adminFooterLink}>{row.officeName ?? 'Escritório removido'}</Link>
                ), sub: row => row.userName ?? row.userEmail ?? (row.userId ? 'Pessoa removida' : 'Processos automáticos') },
              ]} />
          </AdminBlock>
        </>;
      })()}
    </AdminGrid>
  </>;
}

export default officePage('/app/admin/usage', PlatformUsagePage, AdminCanvas);
