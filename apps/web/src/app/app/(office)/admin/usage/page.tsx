import { AdminCanvas } from '@/components/admin/admin-canvas';
import { officePage } from '@/components/lume/canvas-leaf';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requirePlatformPage } from '@/lib/platform';
import { listOfficesForPlatform } from '@/lib/ai-connections-core';
import { AI_TASK_DEFINITIONS, isAiTaskKey } from '@/lib/ai-tasks';
import { traceStatusLabels } from '@/lib/agent-trace-format';
import { formatCredits } from '@/lib/billing/credit-pricing';
import { platformUsage, USAGE_PERIODS, type UsageError, type UsageErrorSource, type UsageFeature, type UsageFilters, type UsagePeriod } from '@/lib/platform-usage';
import { DataTable, Kpi, KpiRow, Pill } from '@/components/canvas/canvas-controls';
import { AdminBar, AdminBlock, AdminBlockHead, AdminFooter, AdminGrid, AdminNote, adminFooterLink, adminLink } from '@/components/admin/admin-blocks';
import { AdminFilterMenu } from '@/components/admin/admin-filters';
import { adminHref } from '@/components/admin/admin-href';
import { AdminMeta } from '@/components/admin/admin-meta';

export const metadata = { title: 'Uso · Administração' };

const zone = 'America/Sao_Paulo';
const whenFormat = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: zone });
const fullFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'medium', timeZone: zone });
const countFormat = new Intl.NumberFormat('pt-BR');
const compactFormat = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
const usdFormat = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
const percentFormat = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? '';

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

/** What failed, in the words the module recorded: a task and error class, a trace status, a run kind. */
function errorSubject(source: UsageErrorSource, subject: string | null) {
  if (!subject) return sourceLabels[source];
  if (source === 'ai') return taskLabel(subject);
  if (source === 'lume') return traceStatusLabels[subject] ?? subject;
  if (source === 'run') return runKinds[subject] ?? subject;
  if (source === 'research') return researchKinds[subject] ?? subject;
  return subject;
}

/** Clients' AI consumption, the features they use and the failures they meet, for one period and optionally one office. */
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
  const data = await platformUsage(context.db, filters);
  const current = { office: filters.officeId ?? undefined, days: filters.days === 30 ? undefined : filters.days };
  const href = (patch: Partial<Record<keyof typeof current, string | number | undefined>>) => adminHref('/app/admin/usage', { ...current, ...patch });
  const officeName = offices.find(office => office.id === filters.officeId)?.name;
  const { summary } = data;
  const failureRate = summary.calls ? summary.failed / summary.calls : 0;
  return <>
    <AdminMeta title="Uso" />
    <AdminGrid>
      <AdminBlock label="Filtros">
        <AdminBar label="Filtrar uso">
          <AdminFilterMenu label={`Cliente: ${officeName ?? 'Todos'}`} active={Boolean(filters.officeId)} options={[
            { label: 'Todos', href: href({ office: undefined }), selected: !filters.officeId },
            ...offices.map(office => ({ label: office.name, href: href({ office: office.id }), selected: filters.officeId === office.id })),
          ]} />
          <AdminFilterMenu label={`Período: últimos ${filters.days} dias`} active options={USAGE_PERIODS.map(days => (
            { label: `Últimos ${days} dias`, href: href({ days: days === 30 ? undefined : days }), selected: filters.days === days }
          ))} />
        </AdminBar>
      </AdminBlock>

      <AdminBlock label="Consumo de IA no período">
        <KpiRow>
          <Kpi label="Chamadas de IA" value={countFormat.format(summary.calls)} />
          <Kpi label="Tokens de entrada" value={tokens(summary.inputTokens)} />
          <Kpi label="Tokens de saída" value={tokens(summary.outputTokens)} />
          <Kpi label="Custo estimado" value={usdFormat.format(summary.costUsd)} />
          <Kpi label="Créditos cobrados" value={formatCredits(summary.millicredits)} />
        </KpiRow>
        <AdminFooter>
          {countFormat.format(summary.people)} {summary.people === 1 ? 'pessoa' : 'pessoas'} em {countFormat.format(summary.offices)} {summary.offices === 1 ? 'escritório' : 'escritórios'}
          {' · '}{countFormat.format(summary.failed)} {summary.failed === 1 ? 'chamada com falha' : 'chamadas com falha'} ({percentFormat.format(failureRate)})
          {' · '}{compactFormat.format(summary.cachedTokens)} tokens de entrada lidos do cache
        </AdminFooter>
      </AdminBlock>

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
            { header: 'Entrada', width: '76px', align: 'end', mono: true, phone: false, cell: row => tokens(row.inputTokens) },
            { header: 'Saída', width: '76px', align: 'end', mono: true, phone: false, cell: row => tokens(row.outputTokens) },
            { header: 'Custo', width: '84px', align: 'end', mono: true, cell: row => usdFormat.format(row.costUsd) },
            { header: 'Créditos', width: '76px', align: 'end', mono: true, phone: false, cell: row => formatCredits(row.millicredits) },
            { header: 'Último uso', width: '96px', align: 'end', mono: true, phone: false, cell: row => when(row.lastUsedAt) },
          ]} />
      </AdminBlock>

      <AdminBlock half labelledBy="usage-features">
        <AdminBlockHead id="usage-features" title="Recursos mais usados" sub="Registros criados no período em cada módulo." />
        <DataTable label="Uso por recurso" rows={data.features.filter(row => row.uses > 0)} rowKey={row => row.feature}
          empty="Nenhum recurso usado no período." columns={[
            { header: 'Recurso', width: 'minmax(0, 1fr)', strong: true, cell: row => featureLabels[row.feature] },
            { header: 'Usos', width: '72px', align: 'end', mono: true, cell: row => countFormat.format(row.uses) },
            { header: 'Pessoas', width: '64px', align: 'end', mono: true, phone: false, cell: row => countFormat.format(row.people) },
          ]} />
      </AdminBlock>

      <AdminBlock half labelledBy="usage-tasks">
        <AdminBlockHead id="usage-tasks" title="Tarefas de IA" sub="Chamadas e tokens por tarefa configurada em IA." />
        <DataTable label="Uso por tarefa de IA" rows={data.tasks} rowKey={row => row.task}
          empty="Nenhuma chamada de IA no período." columns={[
            { header: 'Tarefa', width: 'minmax(0, 1fr)', strong: true, cell: row => taskLabel(row.task),
              sub: row => row.failed ? `${countFormat.format(row.failed)} com falha` : undefined },
            { header: 'Chamadas', width: '76px', align: 'end', mono: true, cell: row => countFormat.format(row.calls) },
            { header: 'Tokens', width: '72px', align: 'end', mono: true, phone: false, cell: row => tokens(row.inputTokens + row.outputTokens) },
            { header: 'Custo', width: '76px', align: 'end', mono: true, phone: false, cell: row => usdFormat.format(row.costUsd) },
          ]} />
      </AdminBlock>

      <AdminBlock half labelledBy="usage-tools">
        <AdminBlockHead id="usage-tools" title="Ferramentas do Lume" sub="Quantas vezes o Lume chamou cada ferramenta." />
        <DataTable label="Ferramentas do Lume mais chamadas" rows={data.tools} rowKey={row => row.tool}
          empty="Nenhuma ferramenta chamada no período." columns={[
            { header: 'Ferramenta', width: 'minmax(0, 1fr)', mono: true, cell: row => row.tool },
            { header: 'Chamadas', width: '76px', align: 'end', mono: true, cell: row => countFormat.format(row.calls) },
            { header: 'Pessoas', width: '64px', align: 'end', mono: true, phone: false, cell: row => countFormat.format(row.people) },
          ]} />
        {filters.days > 30 && <AdminFooter>As execuções do Lume são apagadas após 30 dias; períodos maiores mostram só os últimos 30.</AdminFooter>}
      </AdminBlock>

      <AdminBlock half labelledBy="usage-error-groups">
        <AdminBlockHead id="usage-error-groups" title="Falhas por origem" sub="Onde os fluxos dos clientes falharam no período." />
        <DataTable label="Falhas agrupadas por origem" rows={data.errorGroups} rowKey={row => `${row.source}:${row.subject ?? ''}:${row.detail ?? ''}`}
          empty="Nenhuma falha registrada no período." columns={[
            { header: 'Origem', width: 'minmax(0, 1fr)', strong: true, cell: row => `${sourceLabels[row.source]} · ${errorSubject(row.source, row.subject)}`,
              sub: row => row.detail ?? undefined },
            { header: 'Falhas', width: '64px', align: 'end', mono: true, cell: row => countFormat.format(row.count) },
            { header: 'Pessoas', width: '64px', align: 'end', mono: true, phone: false, cell: row => countFormat.format(row.people) },
            { header: 'Última', width: '96px', align: 'end', mono: true, phone: false, cell: row => when(row.lastAt) },
          ]} />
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
    </AdminGrid>
  </>;
}

export default officePage('/app/admin/usage', PlatformUsagePage, AdminCanvas);
