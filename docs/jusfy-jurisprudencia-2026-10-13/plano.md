# Plano para ampliar a jurisprudência no Lume

Proposta de implementação posterior à investigação de 13/10/2026. Nenhuma etapa foi implementada nesta entrega. O objetivo é oferecer pesquisa direta com filtros e leitura eficiente, seguida de uma entrada por documento, dentro do módulo Pesquisa e da conversa existente do Lume.

Este roteiro inicial foi detalhado no [design da implementação](../jurisprudencia-lume-2026-10-13/README.md). Seus contratos e decisões finais prevalecem, inclusive suporte inicial a PDF/DOCX, operação pertencente à Pesquisa, revisão das questões e conclusão paga transacional.

A [análise posterior do frontend](implementacao-jusfy.md) estabeleceu o mecanismo da busca por peça: upload do original, recomendação por referências de documento e contexto, e renderização dos hits. O [ensaio runtime](ensaio-documento.md) confirmou a sequência e revelou três consultas, pool 40 e vinte hits. Extração, modelo e algoritmo de ranking no servidor seguem desconhecidos.

O comportamento de referência está em [comportamento.md](comportamento.md). O [plano anterior da Pesquisa](../plano-pesquisa-jurisprudencia.md) contém decisões de domínio que continuam relevantes, mas seus trechos antigos sobre SQLite/D1 não descrevem o banco atual. Este plano parte do código PostgreSQL e do [README atual da aplicação](../../apps/web/README.md).

## Base existente conferida no código

| Ponto | O que existe | Diferença a tratar |
| --- | --- | --- |
| [Página de Pesquisa](<../../apps/web/src/app/app/(office)/research/page.tsx>) e [ResearchModule](../../apps/web/src/components/research-module.tsx) | Histórico, modalidade jurisprudência/marcas e reabertura por ID | Manter uma aba Pesquisa e acrescentar entrada por tema/documento dentro da jurisprudência |
| [JurisprudenceWorkspace](../../apps/web/src/components/jurisprudence-workspace.tsx) | Tema, tribunal textual único, consulta externa opcional, resultados e Carregar mais | Seletores estruturados, período, tipos, ordem, melhores trechos e restauração dos critérios |
| [Contratos de pesquisa](../../apps/web/src/lib/research/contracts.ts) | Tribunal único e datas inicial/final; resultados com materiais e versões | Múltiplos tribunais, tipo, ordem, consulta por identificador e informação necessária à citação |
| [Capacidades](../../apps/web/src/lib/capabilities/research.ts) | Operações compartilhadas pelo agente e pela UI, com esquemas próprios | Atualizar os dois contratos de filtros em conjunto, evitando divergência |
| [Serviço](../../apps/web/src/lib/application/research-service.ts) | Histórico privado, páginas duráveis, idempotência, consulta externa e obtenção de materiais | Preservar os critérios completos e a ordem solicitada por página |
| [Recuperação](../../apps/web/src/lib/research/retrieval.ts) | FTS PostgreSQL em português, páginas de 20, filtros por tribunal/data, desempate por ID | Adicionar caminho por número, múltiplos tribunais, tipo e ordenação; gerar trechos de forma segura |
| [Leitor](../../apps/web/src/components/research-reader.tsx) | Ementa/inteiro teor, disponibilidade, origem, obtenção e vínculo ao caso | Reutilizar para leitura completa; enriquecer os resultados sem duplicar o leitor |
| [Histórico](../../apps/web/src/components/research-history.tsx) | Pesquisas privadas da pessoa, combinadas com marcas | Resumir filtros e modalidade, restaurando critérios sem consultar outra fonte desnecessariamente |
| [Conteúdo do caso](../../apps/web/src/lib/research/case-content.ts) | Perfil com documentos, projeção por acesso e alterações com aprovação | Reutilizar autorização e rastreabilidade ao selecionar uma peça; não presumir que já implementa busca por upload |
| [Esquema PostgreSQL](../../apps/web/db/postgres/0001_initial.sql) | Julgado, materiais, versões, pesquisas, resultados e referências | O julgado conferido não possui colunas próprias de tipo normalizado ou data de publicação |

Essa é uma leitura de código, sem verificação de corpus, fontes habilitadas, credenciais ou configuração de produção. A cobertura real de cada ambiente deve ser conferida antes do aceite.

## Decisões propostas de produto

A pesquisa continua em `/app/research`, integrada ao canvas. O histórico de marcas e jurisprudência permanece na entrada do módulo. A escolha entre tema e documento pertence ao formulário de jurisprudência e não cria outro módulo na navegação.

O caminho por tema entrega consulta, filtros, resultados com trechos, citação, leitura e fonte. O caminho por documento identifica questões e termos pesquisáveis, permite sua revisão e executa a mesma pesquisa. Selecionar uma referência para um caso continua sendo uma ação separada, com versão do material fixada.

Os resultados devem informar sua origem e o âmbito pesquisado. Um catálogo de tribunais inclui disponibilidade efetiva; uma opção não pode prometer consulta nacional quando só há corpus local daquela fonte. As contagens são de resultados disponíveis/reportados, com origem clara.

O design segue [DESIGN.md](../../apps/web/DESIGN.md): papel e tinta, tokens existentes, uma conversa, linhas de resultado e estados discretos. A descoberta funcional da Jusfy não exige copiar seu banner, cartões verdes, paleta, widget de WhatsApp ou promessa de êxito jurídico. A cópia do Lume descreve a pesquisa e a necessidade de conferir o inteiro teor.

## Etapa 0: fechar semântica e cobertura

Definir qual data os filtros e a ordem recente usam. Recomenda-se explicitar Data do julgamento na primeira entrega e acrescentar data de publicação apenas quando esse dado estiver disponível e versionado. Datas desconhecidas devem permanecer visíveis como desconhecidas, sem datas inventadas.

Definir o vocabulário normalizado de tipos e sua relação com tipos nativos. O endpoint da Jusfy mostrou onze tipos internos. O frontend agrupa `acordao` em Acórdãos, `decisao_monocratica` e `decisao_terminativa` em Decisões, e `sentenca` em Sentenças. Não inclui explicitamente todos os tipos das facetas nesses grupos. No Lume, manter o tipo nativo e a categoria normalizada, com ausência representada explicitamente, e decidir como apresentar turmas recursais e outros julgados.

Separar tema livre de identificação de processo. Preservar números nativos do STJ e de outras fontes; um número CNJ não identifica sozinho todas as decisões daquele processo. Definir normalização e correspondência para pontuação, espaços e identificadores não CNJ.

Conferir as fontes habilitadas e os metadados realmente ingeridos. Escolher os filtros oferecidos a partir dessa capacidade. A UI observada não fornece uma estratégia de ingestão nacional.

O aceite desta etapa é um contrato único de critérios, exemplos de cada tipo de consulta e uma matriz de filtros suportados por fonte. Nenhuma alteração de banco é necessária antes dessa definição.

## Etapa 1: critérios e busca

Ampliar os contratos existentes com tribunais selecionados, tipos, período e ordem. Modelar consulta temática e consulta por identificador como variantes explícitas. O período possui estado sem limite, relativo ou intervalo validado; material obtido, material pendente e material indisponível permanecem estados distintos.

Validar entradas no servidor e derivar tipos dos esquemas usados na fronteira. Atualizar os contratos de domínio, capacidades, serviço e adaptadores juntos. Todos os consumidores, inclusive o agente, devem receber a mesma semântica.

Ajustar a consulta PostgreSQL para filtrar antes de ordenar e paginar. Ordem por relevância preserva desempate estável; ordem por data também precisa de desempate. Alterar critérios reinicia a página. O cursor deve estar associado à pesquisa e aos critérios, para que não possa ser reutilizado em outra ordenação.

Adicionar uma migração nova somente para metadados que precisem ser persistidos, como tipo e publicação. Preservar tipo nativo e proveniência. Registros antigos com dado ausente continuam pesquisáveis quando não há filtro que os exclua. Fazer eventual preenchimento com fontes verificáveis, sem deduzir o tipo apenas do título.

Manter a distinção entre páginas do acervo e páginas de uma fonte externa. A capacidade não suportada por um adaptador deve ser informada; filtrar somente os 20 registros recebidos não pode fingir que filtrou o corpus inteiro.

O aceite é encontrar um processo conhecido, filtrar dois tribunais e um tipo, aplicar um intervalo e trocar a ordenação sem vazamento de resultados ou cursor. Reabrir o histórico restaura esses mesmos critérios.

## Etapa 2: resultado, citação e filtros na UI

Adicionar seletores de tribunal e tipo, período e ordem ao formulário existente. Usar catálogo de fontes aptas, não uma lista nacional fixa que prometa fontes ausentes. Os atalhos e o painel completo compartilham o mesmo estado. No painel, editar primeiro e aplicar uma vez evita consultas a cada marcação; a primeira entrega pode usar essa regra também nos atalhos.

Cada resultado deve mostrar tribunal, tipo conhecido, número, datas disponíveis e trechos que expliquem a correspondência. Ações previstas são ler, copiar ementa com citação e abrir fonte. O leitor existente mantém inteiro teor, disponibilidade, origem e vínculo ao caso.

Gerar os destaques a partir do texto e das referências do acervo. Renderizar texto e marcações permitidas por componentes, sem executar HTML de uma fonte. Um trecho deve identificar material/versão e campo encontrado. Não reutilizar o trecho de um julgado como fato do cliente.

Uma citação comum às ações de copiar, leitor e referências elimina diferenças entre as três saídas. Omitir campos ausentes de forma coerente, conservar número nativo, distinguir julgamento de publicação e incluir origem. Copiar tem confirmação acessível e mantém o restante da interface utilizável.

Preservar Carregar mais enquanto a paginação durável existente for sequencial. Os botões de primeira/última página da Jusfy não devem ser prometidos sobre fontes que só oferecem cursores. Navegação numerada pode ser acrescentada para páginas já armazenadas; salto arbitrário exige suporte real do backend. A pessoa deve poder voltar dos detalhes sem perder os resultados e o scroll.

O aceite inclui critérios restaurados, destaque correto, cópia com citação, ementa ausente, inteiro teor indisponível, resultado parcial e falha externa com acervo ainda acessível. Testar desktop, 390 px, teclado, modo escuro e volta ao canvas conforme DESIGN.md. Usar controles de 44 px no celular e rótulo Fechar em português.

## Etapa 3: pesquisa orientada por documento

O design final começa por uma peça autorizada do Cofre ou documento salvo do editor, com upload via Cofre. A leitura do extrator confirmou PDF/DOCX e não confirmou DOC legado; esse formato fica fora do MVP. Anexos de conversa são uma entrada posterior com contrato próprio. Os limites e o recorte explícito estão no design, sem promessa automática de todos os formatos do concorrente.

Validar autorização do documento, tipo real, tamanho e extração no servidor. Fixar a versão selecionada. O contexto opcional pertence à pesquisa privada. O documento e seus termos não entram no corpus público de julgados.

Representar as etapas de extração, revisão de questões, consulta e composição de resultados. Permitir revisar questões e termos antes da busca. A pessoa vê o que foi extraído, o que será pesquisado e eventual falha de leitura; texto vazio ou OCR falho não vira pesquisa bem-sucedida.

Reutilizar o modelo configurado, o orçamento e as políticas de conteúdo do Lume. A operação deve receber apenas os trechos necessários e os documentos escolhidos. Vincular a origem das questões à versão do arquivo e conferir o acesso novamente antes de continuar após revogação. Não abrir uma segunda conversa dentro do módulo.

A IA propõe consultas e compara resultados encontrados. O ensaio da Jusfy mostrou consultas distintas para questões da peça; no Lume, recuperar candidatos por questão e consolidar as identidades oferece uma base verificável para a seleção. As identidades e os links vêm da recuperação. Separar relevância ao tema, pertinência ao caso e posição sobre a tese, aproveitando as avaliações existentes onde seus insumos e critérios forem compatíveis. Decisões contrárias relevantes continuam acessíveis.

Prever idempotência, retomada, cancelamento, documento revogado, orçamento esgotado e tentativa de extração repetida. Definir a contabilização de uso do Lume sem copiar automaticamente o consumo por conversa anunciado pela Jusfy. O código e o ensaio estabelecem upload multipart seguido de recomendação JSON por referências de documento e contexto. As respostas foram capturadas; o processamento interno no servidor continua desconhecido.

O aceite é usar uma peça sintética, extrair questões revisáveis e retornar julgados rastreáveis ao acervo/fonte. Conferir número, registro, datas e material de origem em conjunto. O ensaio da Jusfy encontrou divergências entre campos de quatro hits, portanto a mera presença de um link de tribunal é insuficiente para esse aceite. Nenhuma citação pode ser criada apenas pelo modelo. Uma falha ou ausência de fonte aparece explicitamente, sem resultado jurídico inventado.

## Etapa 4: ampliar o corpus

Tratar abrangência nacional como trabalho de dados e operação. Aproveitar o catálogo, jobs, versões e políticas existentes. Priorizar fontes que tragam identidade estável, metadados necessários e atualização verificável. O TJDFT tem consulta temática; o STJ usa recursos ingeridos, conforme o README atual.

Para cada nova fonte, definir aquisição, permissão aplicável, formatos, disponibilidade de inteiro teor, limites, checkpoints, deduplicação e retirada/restrição. Medir qualidade dos metadados e cobertura antes de disponibilizar filtros correspondentes. Preservar orçamento agregado por fonte e privado por escritório.

O acesso autenticado à Jusfy foi usado para observação. Este plano não estabelece sua API como fornecedor do Lume. Uma integração comercial dependeria de um contrato próprio. A interface estudada não comprova qual serviço ou coleta forma seu corpus.

O aceite é uma fonte identificável, ingestão repetível e atualização auditável. A contagem comercial do concorrente não é uma meta de validação suficiente.

## Etapa 5: validação e liberação

Ampliar os testes existentes de pesquisa, capacidades, caso e score para comportamento observável. Cobrir filtros antes de paginação, busca por número, datas ausentes, citação, consultas repetidas, desempates, revogação de documento e isolamento de pesquisas entre pessoas/escritórios. Usar textos sintéticos para contratos e extração de peça.

Atualizar os e2e afetados e acrescentar a jornada de critérios/resultados e a de documento. A coleta real de fonte e a qualidade jurídica da seleção de precedentes são verificações separadas dos testes com fixtures. Nenhum teste sintético comprova cobertura nacional.

Na implementação, executar da raiz `pnpm lint`, `pnpm typecheck` e `pnpm test`. Mudanças em rotas ou compilação exigem `pnpm build`, com ambiente e setup conforme os READMEs. Seguir a skill e2e para as jornadas e pedir autorização antes de iniciar qualquer teste local que crie processos, bancos, build ou artefatos, conforme AGENTS.md. Ao terminar, limpar somente os recursos criados pelo ensaio.

Liberar primeiro os filtros e os resultados, depois a entrada por documento, com critérios próprios de aceite. Expansão nacional pode continuar em paralelo operacionalmente, sem bloquear a melhoria de uma pesquisa que descreve corretamente sua cobertura.

## Restrições preservadas

Todas as operações privadas derivam usuário, escritório e papel da sessão por `requireWorkspace()` e pelo contexto existente. A seleção de um documento ou caso também exige ACL e política de conteúdo, não apenas igualdade de `office_id`. Pesquisas, contexto, perfis e avaliações permanecem privados; somente materiais públicos admitidos pertencem ao acervo compartilhado.

Não alterar autenticação para acompanhar o modelo de iframe da Jusfy. Não expor credenciais ou aceitar URL de fonte arbitrária do navegador. Preservar referências versionadas, obtenção por página solicitada, idempotência e estados reais de indisponibilidade. Novas migrações não reescrevem migrações aplicadas.

## Dependências em aberto

Antes da entrada por documento, falta conferir o contrato de extração/upload existente no Lume e escolher o fluxo de revisão das questões. Antes de equivalência nacional, faltam fonte de dados, cobertura, atualização e operação. O mapeamento dos tipos, o caminho do frontend e as respostas de um PDF sintético foram recuperados. Permanecem desconhecidos o campo de data usado pelo servidor, o comportamento com outros documentos e o processamento interno da recomendação. Essas lacunas não impedem o planejamento e a melhoria do módulo atual.
