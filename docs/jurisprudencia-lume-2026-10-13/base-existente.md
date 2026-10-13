# Base existente para o design da jurisprudência

Este registro descreve a base anterior à implementação. O comportamento novo das etapas 1–3 e suas verificações estão em [implementação](implementacao.md).

Leitura de código em 13/10/2026 para projetar a pesquisa por tema e por documento. Não foram iniciados servidores, testes, bancos ou modelos do Lume. Cobertura de produção e configuração ativa não foram medidas. Os caminhos abaixo descrevem comportamento existente, não a implementação proposta.

## Percurso atual

A UI chama capacidades. O adaptador HTTP deriva usuário, escritório e sessão, aplica autorização e valida os contratos. Pesquisa persiste sessões e páginas privadas; recuperação lê materiais públicos admitidos. O documento privado usado como contexto continua sujeito à política de conteúdo, ACL e versão de origem em cada envio à IA e leitura de conteúdo derivado.

| Entrada ou responsabilidade | Implementação conferida | Restrição para o design |
| --- | --- | --- |
| Formulário e resultados | [JurisprudenceWorkspace](../../apps/web/src/components/jurisprudence-workspace.tsx) | Usa capacidades, restaura tema/filtros, mantém páginas; não criar segunda conversa |
| Contrato de pesquisa | [research/contracts.ts](../../apps/web/src/lib/research/contracts.ts) | Tema, tribunal único, datas e flags de fonte; ainda não representa documento ou candidatos |
| Publicação de capacidades | [capabilities/research.ts](../../apps/web/src/lib/capabilities/research.ts) | Schemas próprios duplicam parte do contrato; unificar ao ampliar |
| Fronteira HTTP | [capability-route.ts](../../apps/web/src/lib/capability-route.ts) | Contexto do servidor, origem para escritas e resposta privada no-store |
| Serviço de Pesquisa | [research-service.ts](../../apps/web/src/lib/application/research-service.ts#L206) | Pesquisa pessoal, idempotência com comparação da entrada, páginas duráveis |
| Recuperação | [retrieval.ts](../../apps/web/src/lib/research/retrieval.ts#L75) | FTS PostgreSQL em português; 20 exibidos ou 30 candidatos internos |
| Publicação do acervo | [catalog.ts](../../apps/web/src/lib/research/catalog.ts) | Apenas registros e materiais oficiais admitidos; texto privado não pertence a essas tabelas |
| Fila de coleta | [jobs.ts](../../apps/web/src/lib/research/jobs.ts) | Lease de 90 s, cinco tentativas, backoff e claims compartilhados de material |
| Fonte externa | [worker.ts](../../apps/web/src/lib/research/worker.ts) | Consulta temática TJDFT; STJ é importação operada, não consulta CKAN por pesquisa |
| Referências de caso | [case-references.ts](../../apps/web/src/lib/research/case-references.ts) | Fixam material histórico e exigem registro de avaliação atual e correspondente; bypass explícito só dispensa status evaluated |

## Documentos privados

O [serviço de uploads](../../apps/web/src/lib/application/uploads-service.ts#L31) já cria referência opaca de original, vinculada à pessoa e ao escritório, com digest, tamanho e MIME. A referência expira em 30 minutos e pode ser consumida uma vez. É uma entrada de bytes, não um documento público de jurisprudência.

O [Cofre](../../apps/web/src/lib/vault.ts#L458) cria originais versionados. `vault_document_version` é imutável, enquanto os chunks atuais são substituídos após extração. `getDocumentChunks` lê somente a extração pronta correspondente à versão ativa. Para uma versão antiga, o design precisa conservar um snapshot autorizado de texto ou extrair novamente o original fixado.

[ManagedFile](../../apps/web/src/lib/documents/managed-file.ts) fixa documento, versão, ID da versão, digest, tamanho, locator interno e políticas. A leitura confere acesso antes e depois dos bytes. Locators não pertencem aos contratos do navegador.

O [extrator](../../apps/web/src/lib/document-extraction.ts) suporta PDF, DOCX, TXT e outros formatos existentes, mas não DOC legado. No Node, PDFs têm limite de 300 páginas, texto por página e OCR nas páginas vazias. As seções conservam referências de página/parágrafo. A extração do Cofre usa o worker Node, inclusive na Cloudflare, para evitar diferença de cobertura em PDFs mistos.

[Anexos do chat](../../apps/web/src/lib/chat-attachments.ts) pertencem à pessoa, ao escritório e à conversa; depois do envio, também à mensagem. O contexto da conversa é obrigatório para reutilizá-los por uma ferramenta do agente. O limite atual de documentos nesse caminho é 25 MiB, com texto limitado a 300 mil caracteres. Isso não define o limite do novo produto.

O [registro da solicitação da pessoa](../../apps/web/src/lib/documents/shared-writing.ts#L27) já preserva texto server-side, políticas e versões observadas em `content_submission`. Abrange documentos prontos do Cofre, páginas do caso, documento pessoal do editor, anexos vinculados e referências autorizadas. O editor salva o snapshot antes de pedir ao Lume. O design deve aproveitar essa representação e suas obrigações de acesso, sem tomar o snapshot como autorização permanente.

## Pesquisa e recuperação

`startResearchSearch` guarda tema, filtros, fonte opcional e política pessoal. Repete a mesma operação quando a chave de idempotência e a entrada coincidem; chave com entrada diferente é rejeitada. Sem atualização explícita, há reutilização de pesquisa idêntica por quinze minutos.

`searchCorpus` transforma até vinte termos em consulta OR de PostgreSQL. Só lê julgados ativos de instalações habilitadas, sem autenticação externa, não suspensas e com consulta/cache/redistribuição permitidos. FTS usa versões atuais, prontas e publicadas, com relevância máxima de chunk por julgado, data de julgamento e ID como desempate. Datas são inclusivas e se referem a julgamento. Não há caminho dedicado por identificador ou ordenação escolhida pela pessoa.

O serviço recupera até trinta candidatos, tenta reranking TypeSafe e exibe vinte. O reranker atual avalia relação com uma consulta temática, não pertinência de um conjunto a uma peça. Seus modos off/shadow/enabled, cache pessoal e configuração versionada devem continuar explícitos. Não reutilizar seus limites como prova de qualidade do novo produto.

As páginas persistem `version_seen_id`, mas sua apresentação lê metadados e ementas atuais. Portanto o histórico atual da pesquisa não é um snapshot completo de citação. As referências do caso já fixam versões históricas. O novo desenho precisa esclarecer qual versão sustenta o destaque, a avaliação e a cópia.

A fonte TJDFT recebe tema e página; alguns filtros são aplicados depois da página recebida. Isso não equivale a filtrar toda a fonte. STJ utiliza recursos ingeridos por operação, com ligação explícita e revisada entre espelho e inteiro teor. Um processo não identifica sozinho a decisão nem autoriza deduplicação por número.

## Avaliação e IA

[Case assessment](../../apps/web/src/lib/research/case-assessment.ts) exige um perfil revisado de caso e compara uma versão de material por vez. Usa seleção limitada de evidências privadas e chunks públicos, com cobertura parcial declarada. Relevância combina questão, fatos e fase; posição sobre a tese é separada. Esse serviço não extrai questões nem produz uma lista de recomendações para uma peça avulsa.

Os [modelos por tarefa](../../apps/web/src/lib/ai-tasks.ts) são configurados por plataforma e resolvidos por [ai-connections.ts](../../apps/web/src/lib/ai-connections.ts). `generateStructured`, em [ai-runtime.ts](../../apps/web/src/lib/ai-runtime.ts#L227), oferece schema, política de conteúdo, sinal de cancelamento e registro de uso. Não devemos fixar um fornecedor ou modelo no design do domínio.

`generateStructured` registra o uso e a cobrança antes de devolver o resultado. `recordUsage` gera um ID aleatório. A chamada atual não grava atomicamente um checkpoint de Pesquisa junto do débito, nem aceita uma identidade de uso determinística. Idempotência de pedido HTTP, por si, não garante idempotência da cobrança após crash de um worker.

[Créditos](../../apps/web/src/lib/billing/credits.ts) cobram chamadas concluídas e OCR. O OCR do Cofre usa documento/original/página para impedir débito repetido. O OCR do chat tem contabilização própria por anexo. [TypeSafe](../../apps/web/src/lib/typesafe/client.ts) tem orçamento e concorrência centrais; isso não é automaticamente um débito dos mesmos créditos do escritório. Preservar esses contratos e registrar separadamente as duas medições.

## Acesso, cancelamento e execução

[WorkspaceContext](../../apps/web/src/lib/application/context.ts) nasce no servidor. Sessão, pessoa, escritório, escopo de caso e billing origin não entram como autoridade no input público. [ContentAdmission](../../apps/web/src/lib/content-admission.ts) confere acesso, sessão original, admissão do caso, política e eventual lease antes do despacho ao provedor.

Cancelar downloads na Pesquisa cancela apenas jobs próprios e pendentes de obtenção/extração. Não cancela uma recomendação em execução, busca externa ou interesse de outra pessoa no mesmo material. A extração compartilhada de um documento do Cofre também não pode ser encerrada globalmente porque uma pesquisa deixou de aguardá-la.

Uma operação nova precisa carregar sua autoridade original e conferir lease, cancelamento, ACL e política antes de cada saída e publicação. Fechar a tela não equivale a cancelar. Revogação impede leitura de texto derivado e novas chamadas, mesmo quando o estado privado da pesquisa ainda existe.

## Limites da observação

A configuração de produção, a cobertura dos tribunais e os modelos ativos não foram conferidos. O [ensaio da Jusfy](../jusfy-jurisprudencia-2026-10-13/ensaio-documento.md) confirmou um PDF textual, duas chamadas, três consultas e vinte hits, sem revelar implementação do servidor. Não há justificativa observada para copiar provider, OCR, motor de ranking ou tamanho nacional do acervo.
