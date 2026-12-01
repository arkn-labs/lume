import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AdminCanvas } from '@/components/admin/admin-canvas';
import { officePage } from '@/components/lume/canvas-leaf';
import { requirePlatformPage } from '@/lib/platform';
import { assignmentOverview } from '@/lib/ai-assignments-core';
import { AI_PROVIDERS, listAiConnections, listOfficesForPlatform, type AiProvider } from '@/lib/ai-connections-core';
import { isChatModel } from '@/lib/ai-defaults';
import { chatHearsAudio } from '@/lib/ai-modalities';
import { providerCatalog } from '@/lib/ai-providers';
import { AI_TASK_DEFINITIONS, AI_TASK_GROUP_DEFINITIONS, isAiTaskKey, isTranscriptionModel } from '@/lib/ai-tasks';
import { modulePrices } from '@/lib/billing/modules';
import { connectionView } from '@/lib/typesafe/config';
import { listPlatformAudit } from '@/lib/audit';
import { auditDetails, platformAuditFilters, platformAuditLabel } from '@/lib/audit-format';
import { platformFeedback } from '@/lib/feedback-core';
import { preferenceLabels, ratingCriteria } from '@/lib/feedback-contract';
import { AiTaskModels } from '@/components/ai-task-models';
import { PlatformConnections } from '@/components/platform-connections';
import { PlatformModulePrices } from '@/components/platform-module-prices';
import { TypesafeSettings } from '@/components/typesafe-settings';
import { CredentialRotation } from '@/components/credential-rotation';
import { DataTable } from '@/components/canvas/canvas-controls';
import { Button } from '@/components/ui/button';
import { DownloadSimpleIcon, InfoIcon } from '@/components/ui/icons';
import {
  AdminBar, AdminBlock, AdminBlockHead, AdminFact, AdminFacts, AdminFooter, AdminGrid, AdminNote, AdminSubTabs, adminButton, adminFooterLink,
} from '@/components/admin/admin-blocks';
import { AdminFilterChip, AdminFilterMenu } from '@/components/admin/admin-filters';
import { adminHref } from '@/components/admin/admin-href';
import { AdminMeta } from '@/components/admin/admin-meta';
import { cn } from '@/lib/utils';

export const metadata = { title: 'Configurações · Administração' };

const TRANSCRIPTION_MODELS = ['gpt-4o-mini-transcribe', 'gpt-4o-transcribe', 'whisper-1'];
const zone = 'America/Sao_Paulo';
const whenFormat = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: zone });
const fullFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'medium', timeZone: zone });
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? '';

const sections = [
  ['', 'IA e conexões'],
  ['precos', 'Preços'],
  ['typesafe', 'TypeSafe'],
  ['credenciais', 'Credenciais'],
  ['auditoria', 'Auditoria'],
  ['avaliacoes', 'Avaliações A/B'],
] as const;
type Section = (typeof sections)[number][0];

const abExports = [
  { href: '/api/platform/feedback', label: 'Exportar avaliações em JSON' },
  { href: '/api/platform/feedback?format=dataset', label: 'Exportar base para avaliação e curadoria' },
  { href: '/api/platform/feedback?history=1', label: 'Exportar histórico das rodadas' },
];

/** Platform settings: AI models & connections, module prices, TypeSafe, credentials, general audit and A/B archive. */
async function PlatformSettingsPage({ searchParams }: PageProps<'/app/admin/settings'>) {
  const context = await requirePlatformPage();
  if (!context) notFound();
  const search = await searchParams;
  const section: Section = sections.find(([slug]) => slug === one(search.secao))?.[0] ?? '';

  const tabHref = (slug: Section) => slug ? `/app/admin/settings?secao=${slug}` : '/app/admin/settings';

  // Load only what the active settings sub-tab needs.
  const [aiData, prices, typesafe, auditData, abData] = await Promise.all([
    section === ''
      ? Promise.all([listAiConnections(context.db), assignmentOverview(context.db)]).then(([connections, overview]) => {
          const catalog = providerCatalog();
          const chat = Object.fromEntries(AI_PROVIDERS.map(provider => [provider, catalog[provider].filter(isChatModel)])) as Record<AiProvider, string[]>;
          const transcription = Object.fromEntries(AI_PROVIDERS.map(provider => [provider, [
            ...(provider === 'openai' ? TRANSCRIPTION_MODELS : []),
            ...catalog[provider].filter(model => isTranscriptionModel(provider, model) ? !TRANSCRIPTION_MODELS.includes(model) : chatHearsAudio(provider, model)),
          ]])) as Record<AiProvider, string[]>;
          const usage: Record<string, string[]> = {};
          for (const [scope, entries] of [['group', overview.groups], ['task', overview.tasks]] as const) {
            for (const entry of entries) {
              const connectionId = entry.assignment?.model.mode === 'explicit' ? entry.assignment.model.connectionId : null;
              if (!connectionId) continue;
              const label = scope === 'task' && isAiTaskKey(entry.key) ? AI_TASK_DEFINITIONS[entry.key].label : AI_TASK_GROUP_DEFINITIONS[entry.key as keyof typeof AI_TASK_GROUP_DEFINITIONS]?.label ?? entry.key;
              (usage[connectionId] ??= []).push(label);
            }
          }
          return { connections, overview, catalogs: { chat, transcription }, usage };
        })
      : null,
    section === 'precos' ? modulePrices() : null,
    section === 'typesafe' ? connectionView() : null,
    section === 'auditoria'
      ? (async () => {
          const group = one(search.group);
          const office = one(search.office);
          const before = one(search.before) || undefined;
          const [audit, offices] = await Promise.all([
            listPlatformAudit(context.db, { group, officeId: office || null, before }),
            listOfficesForPlatform(context.db),
          ]);
          return { audit, offices, group, office, before };
        })()
      : null,
    section === 'avaliacoes' ? platformFeedback(context.db, context.user.id) : null,
  ]);

  return <>
    <AdminMeta title="Configurações" />
    <div className="mb-6">
      <AdminSubTabs label="Seções de Configurações" tabs={sections.map(([slug, label]) => ({
        key: slug || 'ia', label, href: tabHref(slug), active: section === slug,
      }))} />
    </div>

    <AdminGrid>
      {section === '' && aiData && <>
        <AiTaskModels initial={aiData.overview} catalogs={aiData.catalogs} />
        <PlatformConnections initialConnections={aiData.connections} usage={aiData.usage} />
        <AdminBlock label="Nota sobre testes de modelo">
          <AdminNote icon={InfoIcon}>Botões Testar enviam uma requisição mínima ao provider, sem dados de clientes, e podem gerar uma pequena cobrança.</AdminNote>
        </AdminBlock>
      </>}

      {section === 'precos' && prices && <PlatformModulePrices prices={prices} />}

      {section === 'typesafe' && typesafe && <TypesafeSettings initial={typesafe} />}

      {section === 'credenciais' && <CredentialRotation />}

      {section === 'auditoria' && auditData && (() => {
        const { audit, offices, group, office, before } = auditData;
        const selectedOffice = offices.find(item => item.id === office);
        const auditHref = (patch: { group?: string; office?: string; before?: string }) =>
          adminHref('/app/admin/settings', { secao: 'auditoria', group: patch.group, office: patch.office, before: patch.before });
        return (
          <AdminBlock labelledBy="audit-title">
            <AdminBlockHead id="audit-title" title="Auditoria da plataforma" sub="Alterações feitas por administradores e processos automáticos em cobranças, limites, IA e credenciais." />
            <AdminBar label="Filtrar auditoria" actions={
              <AdminFilterMenu label={`Cliente: ${selectedOffice?.name ?? 'Todos'}`} active={Boolean(office)} options={[
                { label: 'Todos', href: auditHref({ group }), selected: !office },
                ...offices.map(item => ({ label: item.name, href: auditHref({ group, office: item.id }), selected: office === item.id })),
              ]} />
            }>
              {platformAuditFilters.map(({ slug, label }) => (
                <AdminFilterChip key={slug || 'all'} pressed={group === slug} href={auditHref({ group: slug || undefined, office: office || undefined })}>{label}</AdminFilterChip>
              ))}
            </AdminBar>
            <DataTable label="Registros de auditoria" tall rows={audit.entries} rowKey={entry => entry.id}
              empty={before ? 'Não há registros mais antigos.' : `Nenhum registro${group || office ? ' com este filtro' : ''}.`} columns={[
                { header: 'Ação', width: 'minmax(0, 1fr)', strong: true, cell: entry => platformAuditLabel(entry.action), sub: entry => auditDetails(entry.details) },
                { header: 'Quem', width: '180px', phone: false, cell: entry => entry.actorName ?? 'Pessoa removida' },
                { header: 'Escritório', width: '210px', cell: entry => !entry.officeId
                  ? <span className="text-muted-foreground">Plataforma</span>
                  : <Link href={`/app/admin/clients/${entry.officeId}?aba=atividade`} className={cn(adminFooterLink, 'text-[13.5px]')}>{entry.officeName ?? 'Escritório removido'}</Link> },
                { header: 'Quando', width: '96px', align: 'end', cell: entry =>
                  <time dateTime={entry.createdAt} title={fullFormat.format(new Date(entry.createdAt))}>{whenFormat.format(new Date(entry.createdAt)).replace(',', '')}</time> },
              ]} />
            {audit.next && <AdminFooter><Link href={auditHref({ group: group || undefined, office: office || undefined, before: audit.next })} className={adminFooterLink}>Mais antigos →</Link></AdminFooter>}
          </AdminBlock>
        );
      })()}

      {section === 'avaliacoes' && abData && (() => {
        const name = (key: string) => abData.models.find(model => model.key === key)?.name ?? key;
        const scores = (model: string, criterion: typeof ratingCriteria[number]['key']) => abData.votes
          .flatMap(vote => vote.assessments.filter(assessment => assessment.model === model).map(assessment => assessment[criterion]))
          .filter((value): value is number => value !== null);
        const average = (values: number[]) => values.length
          ? `${(values.reduce((sum, value) => sum + value, 0) / values.length).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} / 5`
          : 'Sem notas';
        return <>
          <AdminBlock labelledBy="ab-models">
            <AdminBlockHead id="ab-models" title="Avaliações A/B de modelos"
              sub={`${abData.title}, ${abData.votes.length} ${abData.votes.length === 1 ? 'avaliação' : 'avaliações'}. Um voto por usuário, antes da revelação dos modelos.`}
              actions={abExports.map(item => (
                <Button key={item.href} asChild variant="outline" className={adminButton}><a download href={item.href}><DownloadSimpleIcon aria-hidden />{item.label}</a></Button>
              ))} />
            <AdminNote icon={InfoIcon}>Exportações incluem contexto, arquivos, origem e avaliações com autorização de uso, sem nomes ou escritórios.</AdminNote>
            {abData.votes.length === 0 ? <p className="text-[13.5px] text-muted-foreground">Nenhuma avaliação recebida.</p> : <>
              <DataTable label="Preferências e médias por modelo" tall rows={abData.models} rowKey={model => model.key} columns={[
                { header: 'Modelo', width: 'minmax(0, 1fr)', strong: true, cell: model => model.name },
                { header: 'Comparações', width: '96px', align: 'end', phone: false, cell: model => abData.votes.filter(vote => vote.assessments.some(assessment => assessment.model === model.key)).length },
                { header: 'Preferências', width: '96px', align: 'end', phone: false, cell: model => abData.votes.filter(vote => vote.preferredModel === model.key).length },
                ...ratingCriteria.map(criterion => ({
                  header: criterion.label, width: '104px', align: 'end' as const,
                  cell: (model: { key: string }) => average(scores(model.key, criterion.key)),
                  sub: (model: { key: string }) => { const total = scores(model.key, criterion.key).length; return `${total} ${total === 1 ? 'nota' : 'notas'}`; },
                })),
              ]} />
              <AdminFooter>{(['tie', 'neither', 'unsure'] as const).map(key => `${preferenceLabels[key]}: ${abData.votes.filter(vote => vote.preference === key).length}`).join(', ')}</AdminFooter>
            </>}
          </AdminBlock>
          {abData.votes.length > 0 && <AdminBlock labelledBy="ab-votes">
            <AdminBlockHead id="ab-votes" title="Comentários e notas individuais" />
            <div className="flex flex-col">
              {abData.votes.map(vote => (
                <article key={vote.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-sm font-medium">{vote.userName}, {vote.officeName}</h3>
                    <span className="text-[12.5px] text-muted-foreground">{vote.createdAt} UTC</span>
                  </div>
                  <p className="text-[13.5px]">Preferência: {vote.preferredModel ? name(vote.preferredModel) : preferenceLabels[vote.preference]}</p>
                  {vote.comment && <p className="text-[13.5px] break-words whitespace-pre-wrap">{vote.comment}</p>}
                  <div className="grid gap-3 md:grid-cols-2">
                    {vote.assessments.map(assessment => (
                      <div key={assessment.side} className="flex min-w-0 flex-col gap-2.5 rounded-md bg-muted p-3">
                        <h4 className="text-[13.5px] font-medium">{name(assessment.model)} <span className="font-normal text-muted-foreground">(Resposta {assessment.side.toUpperCase()})</span></h4>
                        <AdminFacts>{ratingCriteria.map(criterion => <AdminFact key={criterion.key} label={criterion.label}>{assessment[criterion.key] ?? 'Não avaliei'}</AdminFact>)}</AdminFacts>
                        <p className="text-[13.5px] break-words whitespace-pre-wrap">{assessment.comment || 'Sem comentário sobre esta resposta.'}</p>
                      </div>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          </AdminBlock>}
        </>;
      })()}
    </AdminGrid>
  </>;
}

export default officePage('/app/admin/settings', PlatformSettingsPage, AdminCanvas);
