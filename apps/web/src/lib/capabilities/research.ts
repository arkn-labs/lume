import { z } from 'zod';
import { foundDecision, MAX_DECISIONS, reliabilityLevels, sourceOrigins } from '@/lib/research/jurisprudence-score-contract';
import { trademarkLogoAnalysis, trademarkSearchInput, trademarkSearchView, trademarkHistoryItem, trademarkDetail } from '@/lib/research/trademarks/contracts';
import { searchFiltersSchema as filters,judgmentSummarySchema as judgment,researchPageSchema as page,researchHistorySchema as historyItem,researchSearchViewSchema as searchView,researchStartSchema,confirmResearchDocumentSchema,cancelResearchDocumentSchema,retryResearchDocumentSchema,researchCatalogSchema,documentSourceSchema } from '@/lib/research/contracts';

const identifier = z.string().min(1).max(128);
const materialStatus = z.enum(['pending', 'fetching', 'processing', 'ready', 'unavailable', 'failed', 'restricted']);
const detail = judgment.extend({
  className: z.string().nullable(), rapporteur: z.string().nullable(), metadataRevision: z.number(),
  sourceUpdatedAt: z.string().nullable(), collectedAt: z.string(),
  materials: z.array(z.object({
    id: z.string(), judgmentId: z.string(), kind: z.enum(['ementa', 'full_text']),
    status: materialStatus, currentVersionId: z.string().nullable(), unavailableReason: z.string().nullable(),
    version: z.object({
      id: z.string(), materialId: z.string(), sha256: z.string(), mimeType: z.string(),
      byteSize: z.number(), textContent: z.string().nullable(),
      originalAvailable: z.boolean(),
      parserVersion: z.string(), sourceUrl: z.string().nullable(), collectedAt: z.string(), publishedAt: z.string().nullable(),
    }).nullable(),
    chunks: z.array(z.object({ id: z.string(), materialVersionId: z.string(), ordinal: z.number(), textContent: z.string(), reference: z.string() })),
  })),
});
const idempotencyKey = z.string().trim().min(8).max(128).optional();

const scoredDecision = foundDecision.extend({
  score: z.number().nullable(), isDecision: z.number().nullable(), linkFound: z.boolean(),
  origin: z.enum(sourceOrigins),
  reliability: z.enum(reliabilityLevels), reason: z.string(),
});

const webSearchMode = z.enum(['instant', 'fast', 'auto', 'deep']);
const webSearchItem = z.object({ id: z.string(), query: z.string(), mode: webSearchMode, createdAt: z.string(), resultCount: z.number() });
const webSearchView = webSearchItem.extend({
  results: z.array(z.object({ title: z.string(), url: z.string(), host: z.string(), publishedDate: z.string().nullable(), excerpt: z.string() })),
});

export const researchCapabilities = {
  k5_research_filter_catalog:{module:'research',effect:'read',publish:['agent','webmcp'],description:'Lista os tribunais, tipos e fontes aptos do acervo admitido. Contagens não representam cobertura nacional.',input:z.object({}),output:researchCatalogSchema},
  k5_research_document_options:{module:'research',contentResult:'owned',effect:'read',publish:['agent','webmcp'],description:'Lista peças PDF/DOCX autorizadas no Cofre e documentos salvos no editor, com versão e referências disponíveis. Não concede acesso por ID.',input:z.object({query:z.string().trim().max(180).default('')}),output:z.object({documents:z.array(z.object({source:documentSourceSchema,title:z.string(),status:z.string(),references:z.array(z.string())}))})},
  k5_research_confirm_document_queries:{module:'research',idempotency:'domain',contentResult:'owned',effect:'write',publish:['agent','webmcp'],description:'Confirma a revisão exibida e busca com estas questões numa única ação. Preserva o resultado anterior. Tese exige consulta de contraponto ou distinção.',input:confirmResearchDocumentSchema,output:z.object({search:searchView})},
  k5_research_cancel_document:{module:'research',idempotency:'domain',contentResult:'owned',effect:'write',publish:['agent','webmcp'],description:'Cancela a própria recomendação documental. Não cancela extração compartilhada do Cofre nem obtenções de outra pessoa.',input:cancelResearchDocumentSchema,output:z.object({search:searchView})},
  k5_research_retry_document:{module:'research',idempotency:'domain',contentResult:'owned',effect:'write',publish:['agent','webmcp'],description:'Cria uma tentativa explícita com a sessão e acessos atuais. Após despacho incerto, a tentativa anterior pode ter consumido IA e gerar novamente pode consumir créditos.',input:retryResearchDocumentSchema,output:z.object({search:searchView})},
  k5_research_analyze_trademark_logo: { untrustedResult: true,
    module:'research',effect:'read',publish:['agent','webmcp'],
    description:'Analisa uma imagem de logotipo enviada na Pesquisa (kind upload, uploadId), no Cofre (kind document, documentId) ou anexada à conversa atual (kind attachment, attachmentId). Sugere códigos de Viena validados no catálogo e explica os elementos visuais. A sugestão não é classificação oficial nem prova de conflito e não executa uma pesquisa de marcas. Para pesquisar a imagem no Brand DB, use start_trademark_search com query.kind=logo e o uploadId de uma imagem enviada na Pesquisa; attachmentId e documentId não são uploadId.',
    input:z.object({kind:z.enum(['upload','document','attachment']),uploadId:z.uuid().optional(),documentId:identifier.optional(),attachmentId:z.uuid().optional()})
      .refine(input=>input.kind==='upload'?Boolean(input.uploadId):input.kind==='document'?Boolean(input.documentId):Boolean(input.attachmentId),'Informe a referência da imagem escolhida.'),
    output:z.object({analysis:trademarkLogoAnalysis}),
  },
  k5_research_start_trademark_search: { untrustedResult: true,
    module: 'research', effect: 'read', publish: ['agent', 'webmcp'],
    description: 'Pesquisa marcas por nome (contains/exact/fuzzy/phonetic) ou logotipo enviado na Pesquisa (query.kind=logo, uploadId) no WIPO Global Brand Database, inclusive para o Brasil. Brasil e todos os status são padrões. A automação executa em segundo plano; acompanhe com get_trademark_search. Retorna fontes individuais e permite paginação. Não pesquisa diretamente por códigos de Viena. Ausência de resultados não comprova disponibilidade.',
    input: trademarkSearchInput, output: z.object({ search: trademarkSearchView }),
  },
  k5_research_get_trademark_search: { untrustedResult: true,
    module: 'research', effect: 'read', publish: ['agent', 'webmcp'],
    description: 'Lê a própria pesquisa de marcas neste escritório, seu progresso e resultados com fontes. State completed cobre as páginas solicitadas. Falha ou carga parcial não significa ausência de marcas.',
    input: z.object({ searchId: z.uuid() }), output: z.object({ search: trademarkSearchView }),
  },
  k5_research_list_trademark_searches: {
    module: 'research', effect: 'read', publish: ['agent', 'webmcp'],
    description: 'Lista o histórico privado de pesquisas de marcas da pessoa neste escritório.',
    input: z.object({}), output: z.object({ searches: z.array(trademarkHistoryItem) }),
  },
  k5_research_next_trademark_page: { untrustedResult: true,
    module: 'research', effect: 'read', publish: ['agent', 'webmcp'],
    description: 'Carrega outra página da pesquisa na WIPO ou repete uma página que falhou, preservando os resultados anteriores.',
    input: z.object({ searchId: z.uuid() }), output: z.object({ search: trademarkSearchView }),
  },
  k5_research_get_trademark: { untrustedResult: true,
    module: 'research', effect: 'read', publish: ['agent', 'webmcp'],
    description: 'Lê os detalhes publicados de uma marca encontrada na WIPO, códigos de Viena, versão e link direto. O status da base pode diferir do registro no escritório de origem. Detalhes pending são consultados em segundo plano.',
    input: z.object({ resultId: z.uuid(), retry: z.boolean().default(false) }), output: z.object({ trademark: trademarkDetail }),
  },
  k5_research_cancel_trademark_search: {
    module: 'research', effect: 'read', publish: ['agent', 'webmcp'],
    description: 'Interrompe tarefas pendentes da própria pesquisa de marcas, preservando os resultados obtidos.',
    input: z.object({ searchId: z.uuid() }), output: z.object({ search: trademarkSearchView }),
  },
  k5_research_web_search: { untrustedResult: true,
    module: 'research', contentResult: 'owned', effect: 'read', publish: ['agent', 'webmcp'],
    description: 'Pesquisa na web pela Exa, no modo escolhido, e guarda a pesquisa no histórico da pessoa.',
    input: z.object({ query: z.string().trim().min(2).max(400), mode: webSearchMode.default('auto') }),
    output: z.object({ search: webSearchView }),
  },
  k5_research_list_web_searches: {
    module: 'research', contentResult: 'owned', effect: 'read', publish: ['agent', 'webmcp'],
    description: 'Lista as pesquisas na web feitas pela pessoa neste escritório.',
    input: z.object({}), output: z.object({ searches: z.array(webSearchItem) }),
  },
  k5_research_get_web_search: { untrustedResult: true,
    module: 'research', contentResult: 'owned', effect: 'read', publish: ['agent', 'webmcp'],
    description: 'Reabre uma pesquisa na web do histórico, sem pesquisar de novo.',
    input: z.object({ searchId: identifier }), output: z.object({ search: webSearchView }),
  },
  k5_research_score_jurisprudence: {
    module: 'research', effect: 'read',
    description: 'Avalia a confiabilidade dos julgados que você encontrou com web_search para o caso da pessoa. Envie a questão jurídica, os fatos relevantes do caso e cada julgado com o link exato da página da busca e a ementa fiel. O Jev mede a aderência de cada julgado ao caso (0 a 4) e se a página é uma decisão judicial; o sistema confere se o link veio de uma busca desta conversa e classifica a origem do domínio (tribunal_brasileiro, oficial_brasileiro, estrangeira ou secundaria). Confiabilidade alta só vale para tribunal_brasileiro (.jus.br); fonte secundária fica limitada a média e fonte estrangeira recebe baixa. Nada é descartado: devolve a origem, a confiabilidade (alta, média, baixa ou não avaliada) e o motivo de cada julgado.',
    input: z.object({
      question: z.string().trim().min(5).max(500).describe('A questão jurídica do caso, em português.'),
      caseFacts: z.string().trim().max(2000).optional().describe('Os fatos do caso que importam para comparar os julgados.'),
      decisions: z.array(foundDecision).min(1).max(MAX_DECISIONS),
    }),
    output: z.object({ results: z.array(scoredDecision), evaluated: z.boolean(), note: z.string() }),
    publish: ['agent'],
  },
  k5_research_search_corpus: {
    module: 'research', contentResult: 'owned', effect: 'read',
    description: 'Pesquisa o acervo público de julgados admitidos usando um tema e filtros. Não inicia consulta externa.',
    input: z.object({ theme: z.string().trim().min(2).max(300), filters, cursor: z.string().max(200).optional() }),
    output: z.object({ results: z.array(judgment), nextCursor: z.string().nullable(), total: z.number() }),
    publish: ['agent', 'webmcp'],
  },
  k5_research_get_judgment: {
    module: 'research', contentResult: 'owned', effect: 'read',
    description: 'Lê um julgado público do acervo, seus materiais, versões e origem oficial. Material ausente fica indicado como ausente.',
    input: z.object({ judgmentId: identifier,searchId:identifier.optional(),versionId:identifier.optional() }), output: z.object({ judgment: detail }),
    publish: ['agent', 'webmcp'],
  },
  k5_research_list_history: {
    module: 'research', contentResult: 'owned', effect: 'read', publish: ['agent', 'webmcp'],
    description: 'Lista as pesquisas feitas pela pessoa neste escritório.',
    input: z.object({}), output: z.object({ searches: z.array(historyItem) }),
  },
  k5_research_get_search: {
    module: 'research', contentResult: 'owned', effect: 'read', publish: ['agent', 'webmcp'],
    description: 'Lê uma pesquisa e seu progresso sem consultar fontes externas.',
    input: z.object({ searchId: identifier,revision:z.number().int().nonnegative().optional() }), output: z.object({ search: searchView }),
  },
  k5_research_start_search: {
    idempotency:'domain',
    module: 'research', contentResult: 'owned', effect: 'write', publish: ['agent', 'webmcp'],
    description: 'Inicia pesquisa por tema, identificador exato ou documento autorizado. Tema e número consultam diretamente o acervo. Documento fixa a versão, prepara questões para revisão e cria um único histórico pessoal. Não há cobertura nacional presumida.',
    input: researchStartSchema,
    output: z.object({ search: searchView }),
  },
  k5_research_request_page: {
    idempotency:'domain',
    module: 'research', contentResult: 'owned', effect: 'write', publish: ['agent', 'webmcp'],
    description: 'Solicita uma página adicional de uma pesquisa já criada.',
    input: z.object({ searchId: identifier, cursor: z.string().max(200).optional(), idempotencyKey, approvalId: z.uuid().optional() }),
    output: z.object({ page }),
  },
  k5_research_request_material: {
    module: 'research', contentResult: 'owned', effect: 'write', publish: ['agent', 'webmcp'],
    description: 'Solicita obtenção de material oficial de um julgado.',
    input: z.object({ judgmentId: identifier, kind: z.enum(['ementa', 'full_text']), searchId: identifier.optional(), idempotencyKey, approvalId: z.uuid().optional() }),
    output: z.object({ jobId: z.string().nullable(), status: materialStatus }),
  },
  k5_research_cancel_downloads: {
    module: 'research', contentResult: 'owned', effect: 'write', publish: ['agent', 'webmcp'],
    description: 'Para obtenções pendentes desta pesquisa sem eliminar material já coletado.',
    input: z.object({ searchId: identifier, idempotencyKey }), output: z.object({ cancelled: z.number() }),
  },
} as const;
