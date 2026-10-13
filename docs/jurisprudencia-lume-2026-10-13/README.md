# Design da jurisprudência no Lume

Decisão de arquitetura de 13/10/2026. Este documento conserva o desenho escolhido. As etapas 1–3 foram integradas na branch de implementação; código, cobertura e validação estão em [implementação](implementacao.md). A etapa 4 continua futura.

Ampliar a Pesquisa existente com entradas Por tema, Por número e Por documento. A Pesquisa é dona da operação inteira, do snapshot autorizado às questões, candidatos, resultados e histórico. Arquivos continuam no Cofre; fontes oficiais continuam no acervo público; os workers executam trabalho autorizado dessa operação. A conversa permanece no painel existente.

## Decisões principais

| Decisão | Comportamento resultante |
| --- | --- |
| Um histórico pessoal | Uma peça cria uma pesquisa, com consultas e candidatos internos; não cria seis pesquisas temáticas ocultas |
| Questões visíveis e revisáveis | A pessoa confere interpretação, fatos/alegações e recorte antes de Buscar com estas questões |
| Corpus PostgreSQL primeiro | Usa recuperação existente, sem novo cluster ou dependência da API da Jusfy |
| Versões fixadas | Destaque, avaliação, ementa copiada e citação usam a mesma versão de material |
| Pertinência separada da tese | Decisões contrárias relevantes continuam elegíveis; nenhuma nota significa chance de êxito |
| Uso e checkpoint coordenados | IA paga só entra após a extensão mínima de conclusão transacional e proteção contra redispatch incerto |
| Referência ao caso como ação própria | Uma recomendação da peça não substitui a avaliação correspondente ao perfil atual do caso |

O [ensaio da Jusfy](../jusfy-jurisprudencia-2026-10-13/ensaio-documento.md) confirmou upload, recomendação e consultas reportadas. Nossos limites, revisão, recuperação e avaliação são escolhas deste design. Extração, modelo e ranking internos da Jusfy não são uma especificação recuperada.

## Jornada da pessoa

Por tema mantém a consulta direta. O formulário recebe a questão e filtros estruturados de tribunal, tipo, data do julgamento e ordem. Por número busca identificadores suportados em índices próprios e pode mostrar várias decisões do mesmo processo. Os dois caminhos consultam o acervo sem depender de planejamento documental ou revisão de questões.

Por documento aceita uma peça escolhida no Cofre ou um documento salvo no editor. Enviar peça ao Cofre reutiliza o uploader, a pasta/acesso escolhidos e a extração existentes; a pesquisa aguarda essa preparação. O original permanece visível no local escolhido, sem depósito oculto. O editor salva antes de iniciar. O pedido contém referência e versão esperada; texto, política e versão efetiva são lidos no servidor.

O Lume prepara questões com trechos da peça, identifica fatos documentados, alegações e lacunas e mostra quais páginas/parágrafos leu. A revisão ocorre no canvas. A pessoa pode editar ou excluir questões, informar a tese e escolher filtros. Buscar com estas questões confirma a revisão e inicia recuperação/avaliação numa única ação. Não existe uma etapa separada de Salvar revisão seguida de outra confirmação idêntica.

Resultados mostram questão atendida, tribunal, tipo conhecido, número, datas, trecho encontrado e base usada, ementa ou inteiro teor. Quando há avaliação, mostram as diferenças relevantes e posição sobre a tese. Quando não há, dizem Resultados recuperados, sem análise de pertinência. Ler, copiar ementa com citação, abrir fonte e adicionar ao caso são ações distintas.

O histórico reabre a pesquisa com documento/versão, questões, critérios e resultados que a sustentaram. Reabrir, carregar sua próxima página e copiar não fazem outra chamada de IA. Alterar critérios, inclusive a ordem de recuperação, ou pedir nova cobertura cria execução/revisão explícita e conserva o resultado anterior como histórico. Questões e avaliações podem ser reutilizadas quando seus insumos e versões forem exatamente os mesmos.

## Escopo da primeira entrega documental

Valores abaixo são limites iniciais propostos, sujeitos ao aceite com peças e corpus anotados. Não são metas de qualidade nem cópia dos números da Jusfy.

| Limite | Proposta inicial |
| --- | --- |
| Fonte privada | Uma peça por operação, PDF/DOCX do Cofre ou documento salvo do editor |
| Arquivo | Até 10 MiB; nome e tamanho não substituem validação de conteúdo/MIME no servidor |
| Recorte de texto | Até 60 mil caracteres e 100 páginas para planejamento; excesso pede seleção explícita de páginas/trecho, sem truncamento oculto |
| Questões | Até três; mais questões exigem outro recorte/pesquisa |
| Consultas | Até duas por questão, seis no total; contraponto quando há tese explícita |
| Recuperação | Até vinte hits por consulta; união deduplicada limitada a sessenta decisões |
| Avaliação | Até trinta candidatos, com contexto e lotes limitados pelo transporte/política/orçamento |
| Apresentação | Até vinte itens por página, com candidatos restantes já salvos; não completar quantidade com resultados sem evidência |

DOC legado fica fora porque o extrator atual não o suporta. Anexos pessoais de conversa podem entrar depois, com vínculo de mensagem/conversa e snapshot próprios. Não ampliar o schema público antes de implementar esse contrato. Versões antigas do Cofre só podem iniciar nova pesquisa quando houver extração histórica comprovada; o MVP inicia na versão atual escolhida e conserva seu snapshot depois da captura.

## Recuperação e seleção

O acervo continua em PostgreSQL com FTS em português. O caminho por identificador usa aliases normalizados com proveniência da fonte. Não executa uma pesquisa temática como fallback silencioso. Número de processo, número de registro e identidade da decisão são conceitos distintos.

Filtros são restrições, não sugestões. Tribunais múltiplos, tipo normalizado, fonte escolhida e intervalo inclusivo de julgamento atuam antes do limite dos candidatos. Recentes preserva ordenação por data, sem reranking temático substituir essa escolha. Tipos desconhecidos continuam explícitos; não assumir Acórdão pelo título. O catálogo da tela deriva do acervo e das instalações aptas, com cobertura/atualização conhecidas ou declaradas desconhecidas.

Consultas documentais preservam a origem da questão. Conceitos jurídicos inferidos podem ser revisados pela pessoa; um trecho do documento não transforma automaticamente toda inferência em fato. O modelo não produz IDs ou URLs confiáveis. Identidades, citações e links vêm de materiais admitidos e de seus registros de origem.

A união intercala listas por questão em rodadas determinísticas, conserva associações e ranks originais e remove somente duplicatas de identidade de decisão admitida. Não deduplicar todas as decisões de um processo. Metade inicial do orçamento por questão é destinada à consulta principal; a outra metade pode buscar aplicação contrária, exceção ou distinção se existe tese. Sem tese explícita, ambas cobrem aspectos da questão. Isso oferece uma estratégia de contraponto, sem afirmar que todos os precedentes contrários foram encontrados.

O planejamento usa uma nova tarefa configurável `extraction.research_questions`, com saída estruturada e trechos verificados. A comparação reutiliza TypeSafe, suas dimensões de pertinência e adequação, com versão própria de perguntas para documento. Não chama o serviço de caso fingindo um perfil persistido, não cria caso artificial e não usa o reranker temático como se avaliasse a peça.

Em modo enabled, a avaliação pode ordenar por pertinência e produzir motivos a partir das dimensões e evidências verificadas. A posição supports/opposes/mixed/unrelated/insufficient não entra no peso de relevância. Fatos/fase desconhecidos limitam adequação; não recebem valores inventados. Em off/shadow, falha ou orçamento esgotado, os candidatos continuam identificados como recuperados e não classificados. Resultados com evidência insuficiente permanecem fora de recomendações afirmativas.

O contexto público é selecionado nos chunks que atenderam às consultas, com material/versão/localização, e não apenas nos primeiros chunks. O contexto privado usa trechos associados às questões, fatos e lacunas revisadas. Cobertura parcial de ementa/inteiro teor ou da peça fica persistida e visível. Motivos podem usar rótulos das dimensões e trechos; não exigem outra chamada generativa apenas para fabricar explicações.

Para a ordem Recente na modalidade documental, ordenar por data entre os candidatos recuperados com os critérios. A tela informa esse recorte; uma seleção limitada de candidatos não é um ranking global de todo o tribunal. Maior pertinência usa a avaliação aplicada, com desempates pelos ranks de recuperação, data e identidade estável.

## Fontes oficiais e privacidade

Consulta externa continua opcional e desligada por padrão. O primeiro caminho documental usa somente o acervo admitido. Quando a extensão externa estiver pronta, a pessoa vê destinatários e termos efetivos; a aprovação existente vincula esses dados à revisão. Arquivo, fatos identificadores, locators e contexto completo não são enviados a recuperadores por conveniência.

Capacidade por fonte/operador distingue filtro nativo, filtro verificável só na página recebida e não suportado. Fonte sem filtro/ordem global não promete total filtrado ou ordem global. Uma página TJDFT pode contribuir resultados parcialmente verificados, com cobertura própria. STJ continua limitado aos recursos ingeridos. Uma fonte não apta é marcada como não consultada; os critérios não são relaxados para completar a lista.

Não adicionar automaticamente novos fornecedores de busca ou credenciais. Minimizadas, as consultas ainda podem ser sensíveis e continuam sujeitas à política. O aceite do modelo de IA configurado não autoriza outro destinatário externo. A operação privada guarda herança de acesso do documento e das fontes em questões, motivos e snapshots; revogação impede novas saídas e leitura dependente.

## Citações e vínculo ao caso

Cada item guarda identidade do julgado, versão/digest do material, snapshot de metadados, endereço admitido e trechos exatos. Servidor verifica pertencimento da versão ao julgado, identidade nativa, coerência dos campos e ligação de inteiro teor quando aplicável. Registro/data divergentes ficam como pendência de identidade, sem uma citação marcada como conferida. Metadados ausentes são omitidos; ementa não vira prova de leitura do inteiro teor.

A cópia usa a ementa integral daquela versão e uma referência formatada pelo mesmo compositor do leitor/referências. Data de publicação judicial, quando existir, é distinta de `research_material_version.published_at`, que marca publicação do material no acervo; não usar esse timestamp como data do tribunal. Destaques são spans de texto, não HTML remoto. Fonte indisponível não é substituída silenciosamente por texto ou link novo. Histórico antigo sem snapshot suficiente recebe identificação de legado; não reconstruir certeza histórica a partir de metadados atuais.

Adicionar ao caso preserva [o gate existente](../../apps/web/src/lib/research/case-references.ts#L90): um registro de avaliação atual, correspondente ao caso e à versão do material, é obrigatório. Bypass só permite status diferente de evaluated, nunca dispensa o registro/correspondência. A recomendação documental pode apoiar uma proposta de perfil, mas a alteração compartilhada precisa da aprovação existente e de nova avaliação quando muda o perfil.

## Responsabilidades e implementação

| Local existente ou proposto | Responsabilidade |
| --- | --- |
| [research/contracts.ts](../../apps/web/src/lib/research/contracts.ts) | Schema único topic/identifier/document, filtros, estados e snapshots; capacidades derivam/importam esses contratos |
| [capabilities/research.ts](../../apps/web/src/lib/capabilities/research.ts), [adaptador](../../apps/web/src/lib/application/research-capability-service.ts) e rotas | Validação/adaptação finas; contexto nasce da sessão; nenhuma etapa interna aceita payload pronto do cliente |
| [research-service.ts](../../apps/web/src/lib/application/research-service.ts) | Fachada pública de Pesquisa, histórico e pesquisa direta; integra a operação documental ao mesmo recurso |
| Proposto `application/research-document-service.ts` | Dono de snapshot, revisão, candidatos, checkpoints e transições documentais; helpers locais não exportados |
| [retrieval.ts](../../apps/web/src/lib/research/retrieval.ts), [catalog.ts](../../apps/web/src/lib/research/catalog.ts) e adapters | Filtros/identificadores, candidatos públicos, identidade/versionamento e capacidades por fonte |
| Worker Node existente; entrada proposta `processNextResearchDocumentRun` | Reclama trabalho do domínio Pesquisa e executa; não possui outro estado de negócio |
| [ai-runtime.ts](../../apps/web/src/lib/ai-runtime.ts), [credits.ts](../../apps/web/src/lib/billing/credits.ts), [typesafe/client.ts](../../apps/web/src/lib/typesafe/client.ts) | Mantêm configuração, política e contabilização; recebem conclusão coordenada opt-in para este fluxo |
| [JurisprudenceWorkspace](../../apps/web/src/components/jurisprudence-workspace.tsx), leitor e histórico | Formulário, revisão, estados e resultados no canvas; sem segundo chat |

São propostas as novas funções/arquivos; os links apontam apenas para arquivos existentes. O serviço documental é server-only, com helpers não exportados. Restringir mecanicamente a importação de sua entrada de processamento aos executores existentes, sem rota pública que aceite lease ou resposta de provedor. Worker externo continua responsável por coleta e obtenção judicial. Extração do original privado reaproveita o Cofre. Não criar nova autenticação, storage público para peças, motor genérico de workflow ou módulo de navegação.

## Ordem de entrega

1. Consolidar contratos, catálogo/semântica, metadados de tipo e aliases de identidade. Entregar filtros, número, ordem, snippets/cópia e snapshots em Pesquisa direta. Migrar capacidades/UI/agente e testes juntos.
2. Entregar operação documental privada, snapshot, estados de revisão, reabertura, cancelamento e autoridade. Só ligar planejamento pago depois da conclusão transacional, deduplicação de uso e proteção contra retries ocultos estarem verificadas.
3. Ligar planejamento por tarefa e recuperação interna; acrescentar comparação TypeSafe off/shadow/enabled. Validar pertinência e contrapontos com corpus anotado antes de habilitar classificações para usuários.
4. Habilitar fontes externas aptas e novos formatos/entradas por contrato próprio, com validação de cobertura e termos. Expansão nacional permanece frente de dados e operação, não promessa do novo formulário.

O primeiro aceite documental é uma peça com trechos localizados, questões revisadas e julgados/citações reconstruíveis sem outra chamada. A prontidão inclui falhas de extração, cancelamento, perda de lease, revogação, commit incerto e saldo insuficiente. Os critérios detalhados estão em [validação](validacao.md).

## Documentos de implementação

- [Contratos propostos](contratos.md): uso do chamador, tipos e interface pública.
- [Execução e persistência](execucao.md): máquina de estados, tabelas, leases e conclusão paga.
- [Base existente](base-existente.md): caminhos e limites conferidos no código.
- [Decisão entre alternativas](sintese.md): base escolhida, enxertos e rejeições.
- [Critérios de aceite](validacao.md): testes e jornadas exigidos; resultados de execução em [implementação](implementacao.md).

Os limites precisam de validação empírica; fontes/modelos/cobertura de produção não foram auditados. Isso é uma dependência de liberação já definida, não motivo para deixar o contrato ou a arquitetura em aberto.
