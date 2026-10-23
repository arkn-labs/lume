import { AdminCanvas } from '@/components/admin/admin-canvas';
import { officePage } from '@/components/lume/canvas-leaf';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requirePlatformPage } from '@/lib/platform';
import { listOfficesForPlatform } from '@/lib/ai-connections-core';
import { AI_TASK_DEFINITIONS, isAiTaskKey } from '@/lib/ai-tasks';
import { traceStatusLabels } from '@/lib/agent-trace-format';
import { listAgentTraces } from '@/lib/agent-traces';
import { formatUsd, MICRO } from '@/lib/billing/usage-pricing';
import { usageSettings, usageStatus, type UsageStatus } from '@/lib/billing/usage';
import { platformUsage, USAGE_PERIODS, type UsageError, type UsageErrorSource, type UsageFeature, type UsageFilters, type UsagePeriod } from '@/lib/platform-usage';
import { DataTable, Kpi, KpiRow, Pill } from '@/components/canvas/canvas-controls';
import { AdminBar, AdminBlock, AdminBlockHead, AdminFact, AdminFacts, AdminFooter, AdminGrid, AdminNote, adminFooterLink, adminLink } from '@/components/admin/admin-blocks';
import { AdminFilterChip, AdminFilterMenu } from '@/components/admin/admin-filters';
import { adminHref } from '@/components/admin/admin-href';
import { AdminMeta } from '@/components/admin/admin-meta';
import { elapsed } from '@/components/admin/admin-format';
import { BarList, DailyColumns, LimitMeter } from '@/components/admin/usage-charts';

export const metadata = { title: 'Uso · Administração' };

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

/** The sections of Uso. Traces (Execuções) live here, scoped by the same client and period. */
const sections = [['', 'Visão geral'], ['pessoas', 'Pessoas'], ['execucoes', 'Execuções'], ['falhas', 'Falhas']] as const;
type Section = (typeof sections)[number][0];
const traceFilters = [['', 'Todas'], ['failed', 'Com falha'], ['halted', 'Interrompidas'], ['running', 'Em andamento']] as const;

const featureLabels: Record<UsageFeature, string> = {
  lume: 'Conversas com o Lume', vault: 'Documentos enviados ao Cofre', research: 'Pesquisas de jurisprudência',
  agenda: 'Tarefas e compromissos', artifacts: 'Peças e documentos do Lume', runs: 'Cronologias e minutas',
  casePages: 'Páginas de caso', calc: 'Cálculos jurídicos', feeQuotes: 'Propostas de honorários', signatures: 'Pedidos de assinatura',
};
const sourceLabels: Record<UsageErrorSource, string> = { ai: 'IA', lume: 'Lume', vault: 'Cofre', research: 'Pesquisa', run: 'Cronologia ou minuta' };
const runKinds: Record<string, string> = { chronology: 'Cronologia', draft: 'Minuta' };
const researchKinds: Record<string, string> = { topic: 'Busca por tema', identifier: 'Busca por número', document: 'Busca a partir de peça' };

const taskLabel = (task: string) => isAiTaskKey(task) ? AI_TASK_DEFINITIONS[task].label : task;
const tokens = (value: number) => <span title={`${countFormat.format(value)} tokens`}>{compactFormat.format(value)}</span>;
const when = (value: string) => <time dateTime={new Date(value).toISOString()} title={fullFormat.format(new Date(value))}>{whenFormat.format(new Date(value)).replace(',', '')}</time>;
const limitShare = (status: UsageStatus) => status.limitMicro > 0 ? status.usedMicro / status.limitMicro : 1;

/** What failed, in the words the module recorded: a task and error class, a trace status, a run kind. */
function errorSubject(source: UsageErrorSource, subject: string | null) {
  if (!subject) return sourceLabels[source];
  if (source === 'ai') return taskLabel(subject);
  if (source === 'lume') return traceStatusLabels[subject] ?? subject;
  if (source === 'run') return runKinds[subject] ?? subject;
  if (source === 'research') return researchKinds[subject] ?? subject;
  return subject;
}

/** Clients' AI cost over time, by client and task, the people behind it, the Lume's executions and the failures met. */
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
  const current = { office: filters.officeId ?? undefined, days: filters.days === 30 ? undefined : filters.days, secao: section || undefined,
    status: section === 'execucoes' && traceStatus ? traceStatus : undefined };
  const href = (patch: Partial<Record<keyof typeof current, string | number | undefined>>) => adminHref('/app/admin/usage', { ...current, ...patch });
  const officeName = offices.find(office => office.id === filters.officeId)?.name;

  const [data, settings, traces] = await Promise.all([
    platformUsage(context.db, filters), usageSettings(),
    section === 'execucoes' ? listAgentTraces(context.db, { status: traceStatus, officeId: filters.officeId, days: filters.days, limit: 100 }) : null,
  ]);
  // The limit each client is at now, beside what it cost in the period.
  const limits = new Map(await Promise.all((filters.officeId ? [filters.officeId] : data.offices.map(row => row.officeId))
    .map(async id => [id, await usageStatus(id)] as const)));
  const { summary } = data;
  const failureRate = summary.calls ? summary.failed / summary.calls : 0;
  const planUsd = settings.planUsageMicro / MICRO;
  const activeDays = data.daily.filter(day => day.calls > 0).length;
  const officeLimit = filters.officeId ? limits.get(filters.officeId) : undefined;

  return <>
    <AdminMeta title="Uso" />
    <AdminGrid>
      <AdminBlock label="Seções e filtros">
        <AdminBar label="Seções de uso" actions={<>
          <AdminFilterMenu label={`Cliente: ${officeName ?? 'Todos'}`} active={Boolean(filters.officeId)} options={[
            { label: 'Todos', href: href({ office: undefined }), selected: !filters.officeId },
            ...offices.map(office => ({ label: office.name, href: href({ office: office.id }), selected: filters.officeId === office.id })),
          ]} />
          <AdminFilterMenu label={`Período: últimos ${filters.days} dias`} active options={USAGE_PERIODS.map(days => (
            { label: `Últimos ${days} dias`, href: href({ days: days === 30 ? undefined : days }), selected: filters.days === days }
          ))} />
        </>}>
          {sections.map(([slug, label]) => (
            <AdminFilterChip key={slug} pressed={section === slug} href={href({ secao: slug || undefined, status: undefined })}>{label}</AdminFilterChip>
          ))}
        </AdminBar>
      </AdminBlock>

      {section === '' && <>
        <AdminBlock label="Resumo do período">
          <KpiRow>
            <Kpi label="Custo estimado" value={usdFormat.format(summary.costUsd)} />
            <Kpi label="Cobrado dos limites" value={formatUsd(summary.chargedMicro)} />
            <Kpi label="Chamadas de IA" value={countFormat.format(summary.calls)} />
            <Kpi label="Taxa de falha" value={percentFormat.format(failureRate)} />
            <Kpi label={filters.officeId ? 'Pessoas ativas' : 'Clientes ativos'} value={countFormat.format(filters.officeId ? summary.people : summary.offices)} />
          </KpiRow>
          <AdminFooter>
            {tokens(summary.inputTokens)} tokens de entrada ({compactFormat.format(summary.cachedTokens)} do cache) · {tokens(summary.outputTokens)} de saída
            {' · '}{plural(summary.people, 'pessoa', 'pessoas')} em {plural(summary.offices, 'escritório', 'escritórios')}
          </AdminFooter>
        </AdminBlock>

        <AdminBlock labelledBy="usage-daily">
          <AdminBlockHead id="usage-daily" title="Custo de IA por dia"
            sub={summary.calls
              ? `${usdFormat.format(summary.costUsd)} em ${plural(activeDays, 'dia com uso', 'dias com uso')} · média de ${usdFormat.format(summary.costUsd / filters.days)} por dia`
              : 'Nenhuma chamada de IA no período.'} />
          <DailyColumns label="Custo de IA por dia" formatTick="usd" points={data.daily.map(day => ({
            day: day.day, value: day.costUsd, display: usdFormat.format(day.costUsd),
            detail: `${plural(day.calls, 'chamada', 'chamadas')}${day.failed ? ` · ${plural(day.failed, 'falha', 'falhas')}` : ''}`,
          }))} />
        </AdminBlock>

        {officeLimit ? (
          <AdminBlock half card labelledBy="usage-limit">
            <AdminBlockHead id="usage-limit" title="Limite do cliente"
              sub={officeLimit.window.kind === 'plan' ? `Mês do plano, renova em ${dayFormat.format(new Date(officeLimit.window.end))}.` : 'Uso inicial, antes de assinar o plano.'} />
            <LimitMeter used={limitShare(officeLimit)} label="Limite de uso do cliente" />
            <AdminFacts>
              <AdminFact label="Usado" mono>{percentFormat.format(limitShare(officeLimit))}</AdminFact>
              <AdminFact label="Custo no limite" mono>{formatUsd(officeLimit.usedMicro)} de {formatUsd(officeLimit.limitMicro)}</AdminFact>
              {officeLimit.extraMicro > 0 && <AdminFact label="Uso extra" mono>{formatUsd(officeLimit.extraMicro)}</AdminFact>}
            </AdminFacts>
          </AdminBlock>
        ) : (
          <AdminBlock half labelledBy="usage-offices">
            <AdminBlockHead id="usage-offices" title="Custo por cliente"
              sub={`Custo no período e quanto do limite atual cada cliente já usou. O plano dá ${usdFormat.format(planUsd)} (${brlFormat.format(planUsd * settings.usdBrl)}) de custo por mês.`} />
            <BarList label="Custo de IA por cliente" empty="Nenhuma chamada de IA no período." rows={data.offices.map(row => {
              const status = limits.get(row.officeId);
              return { key: row.officeId, label: row.officeName ?? 'Escritório removido', value: row.costUsd, display: usdFormat.format(row.costUsd),
                href: href({ office: row.officeId }),
                sub: [plural(row.calls, 'chamada', 'chamadas'), status && `${percentFormat.format(limitShare(status))} do limite ${status.window.kind === 'plan' ? 'do mês' : 'inicial'}`]
                  .filter(Boolean).join(' · ') };
            })} />
          </AdminBlock>
        )}

        <AdminBlock half labelledBy="usage-tasks">
          <AdminBlockHead id="usage-tasks" title="Custo por tarefa" sub="Tarefas configuradas em IA, pelo custo no período." />
          <BarList label="Custo de IA por tarefa" empty="Nenhuma chamada de IA no período." rows={[...data.tasks].sort((a, b) => b.costUsd - a.costUsd).map(row => ({
            key: row.task, label: taskLabel(row.task), value: row.costUsd, display: usdFormat.format(row.costUsd),
            sub: [plural(row.calls, 'chamada', 'chamadas'), `${compactFormat.format(row.inputTokens + row.outputTokens)} tokens`, row.failed && plural(row.failed, 'falha', 'falhas')].filter(Boolean).join(' · '),
          }))} />
        </AdminBlock>

        <AdminBlock half labelledBy="usage-features">
          <AdminBlockHead id="usage-features" title="Recursos mais usados" sub="Registros criados no período em cada módulo." />
          <BarList label="Uso por recurso" empty="Nenhum recurso usado no período." rows={data.features.filter(row => row.uses > 0).map(row => ({
            key: row.feature, label: featureLabels[row.feature], value: row.uses, display: countFormat.format(row.uses), sub: plural(row.people, 'pessoa', 'pessoas'),
          }))} />
        </AdminBlock>

        <AdminBlock half labelledBy="usage-tools">
          <AdminBlockHead id="usage-tools" title="Ferramentas do Lume" sub="Quantas vezes o Lume chamou cada ferramenta." />
          <BarList label="Ferramentas do Lume mais chamadas" empty="Nenhuma ferramenta chamada no período." rows={data.tools.slice(0, 10).map(row => ({
            key: row.tool, label: row.tool, value: row.calls, display: countFormat.format(row.calls), sub: plural(row.people, 'pessoa', 'pessoas'),
          }))} />
          {filters.days > 30 && <AdminFooter>As execuções do Lume são apagadas após 30 dias; períodos maiores mostram só os últimos 30.</AdminFooter>}
        </AdminBlock>
      </>}

      {section === 'pessoas' && (
        <AdminBlock labelledBy="usage-people">
          <AdminBlockHead id="usage-people" title="Consumo por pessoa" sub="As 50 pessoas que mais usaram tokens no período." />
          <DataTable label="Consumo de IA por pessoa" rows={data.people} rowKey={row => `${row.officeId}:${row.userId ?? 'system'}`}
            empty="Nenhuma chamada de IA no período." columns={[
              { header: 'Pessoa', width: 'minmax(0, 1fr)', strong: true, cell: row => row.name ?? (row.userId ? 'Pessoa removida' : 'Processos automáticos'), sub: row => row.email ?? undefined },
              { header: 'Escritório', width: '180px', cell: row => filters.officeId
                ? row.officeName ?? 'Escritório removido'
                : <Link href={href({ office: row.officeId })} className={adminFooterLink} title="Ver só este escritório">{row.officeName ?? 'Escritório removido'}</Link> },
              { header: 'Chamadas', width: '76px', align: 'end', mono: true, phone: false, cell: row => countFormat.format(row.calls),
                sub: row => row.failed ? `${countFormat.format(row.failed)} com falha` : undefined },
              { header: 'Tokens', width: '76px', align: 'end', mono: true, phone: false, cell: row => tokens(row.inputTokens + row.outputTokens) },
              { header: 'Custo', width: '84px', align: 'end', mono: true, cell: row => usdFormat.format(row.costUsd) },
              { header: 'Cobrado', width: '88px', align: 'end', mono: true, phone: false, cell: row => formatUsd(row.chargedMicro) },
              { header: 'Último uso', width: '96px', align: 'end', mono: true, phone: false, cell: row => when(row.lastUsedAt) },
            ]} />
        </AdminBlock>
      )}

      {section === 'execucoes' && traces && (
        <AdminBlock labelledBy="usage-traces">
          <AdminBlockHead id="usage-traces" title="Execuções do Lume" sub="As 100 conversas mais recentes do período. Abra uma para seguir o que o agente fez." />
          <AdminNote>Estes registros guardam conteúdo de clientes. Abra só o necessário para investigar.</AdminNote>
          <AdminBar label="Filtrar execuções">
            {traceFilters.map(([value, label]) => (
              <AdminFilterChip key={value} pressed={traceStatus === value} href={href({ status: value || undefined })}>{label}</AdminFilterChip>
            ))}
          </AdminBar>
          <DataTable label="Execuções do Lume" tall rows={traces} rowKey={trace => trace.id} rowHref={trace => `/app/admin/traces/${trace.id}`}
            empty={`Nenhuma execução no período${traceStatus ? ' com este filtro' : ''}.`} columns={[
              { header: 'Início', width: '96px', mono: true, cell: trace => when(trace.startedAt) },
              { header: 'Escritório', width: 'minmax(0, 1fr)', strong: true, cell: trace => trace.officeName, sub: trace => trace.userEmail },
              { header: 'Modelo', width: '108px', mono: true, phone: false, cell: trace => trace.modelId },
              { header: 'Resultado', width: '196px', cell: trace => <Pill tone={trace.status === 'failed' ? 'accent' : 'muted'}>{traceStatusLabels[trace.status] ?? trace.status}</Pill>,
                sub: trace => trace.error ?? undefined },
              { header: 'Etapas', width: '52px', align: 'end', mono: true, phone: false, cell: trace => trace.steps },
              { header: 'Ferramentas', width: '84px', align: 'end', mono: true, phone: false, cell: trace => trace.toolCalls },
              { header: 'Duração', width: '64px', align: 'end', mono: true, cell: trace => elapsed(trace.startedAt, trace.finishedAt) },
            ]} />
          {filters.days > 30 && <AdminFooter>As execuções do Lume são apagadas após 30 dias.</AdminFooter>}
        </AdminBlock>
      )}

      {section === 'falhas' && <>
        <AdminBlock labelledBy="usage-error-groups">
          <AdminBlockHead id="usage-error-groups" title="Falhas por origem" sub={`${plural(summary.failed, 'chamada de IA falhou', 'chamadas de IA falharam')} no período (${percentFormat.format(failureRate)}).`} />
          <BarList label="Falhas agrupadas por origem" empty="Nenhuma falha registrada no período." rows={data.errorGroups.map(row => ({
            key: `${row.source}:${row.subject ?? ''}:${row.detail ?? ''}`, label: `${sourceLabels[row.source]} · ${errorSubject(row.source, row.subject)}`,
            value: row.count, display: countFormat.format(row.count),
            sub: [row.detail, plural(row.people, 'pessoa', 'pessoas'), `última em ${whenFormat.format(new Date(row.lastAt)).replace(',', '')}`].filter(Boolean).join(' · '),
          }))} />
        </AdminBlock>

        <AdminBlock labelledBy="usage-errors">
          <AdminBlockHead id="usage-errors" title="Falhas recentes" sub="As 50 mais recentes. Falhas do Lume abrem a execução." />
          <AdminNote>Mensagens de erro podem citar conteúdo de clientes. Abra só o necessário para investigar.</AdminNote>
          <DataTable<UsageError> label="Falhas recentes" tall rows={data.errors} rowKey={row => `${row.source}:${row.id}`}
            empty="Nenhuma falha registrada no período." columns={[
              { header: 'Quando', width: '96px', mono: true, cell: row => when(row.at) },
              { header: 'Falha', width: 'minmax(0, 1fr)', strong: true, sub: row => row.detail ?? undefined, cell: row => row.traceId
                ? <Link href={`/app/admin/traces/${row.traceId}`} className={adminLink}>{errorSubject(row.source, row.subject)}</Link>
                : errorSubject(row.source, row.subject) },
              { header: 'Origem', width: '150px', cell: row => <Pill tone={row.source === 'lume' ? 'accent' : 'muted'}>{sourceLabels[row.source]}</Pill> },
              { header: 'Quem', width: '220px', cell: row => row.userName ?? row.userEmail ?? (row.userId ? 'Pessoa removida' : 'Processos automáticos'),
                sub: row => row.officeName ?? 'Escritório removido' },
            ]} />
        </AdminBlock>
      </>}
    </AdminGrid>
  </>;
}

export default officePage('/app/admin/usage', PlatformUsagePage, AdminCanvas);
