# Implementação da Jusfy recuperada do frontend

A segunda rodada de 13/10/2026 recuperou o JavaScript efetivamente carregado na página e estabeleceu o caminho do formulário aos endpoints. Já é possível implementar no Lume a mesma sequência de operações de pesquisa por documento. Extração, modelo de IA, recuperação, ranking e formação do corpus continuam internos ao servidor da Jusfy e não foram recuperados.

O envio ao vivo foi inicialmente bloqueado pelo acesso a arquivos da extensão. Após a habilitação pelo usuário e reconexão do Chrome, um único envio sintético confirmou upload e recomendação HTTP 200. O [ensaio por documento](ensaio-documento.md) registra as respostas, as três consultas retornadas e os vinte julgados. Os registros, hashes e limites da análise estática estão em [evidências da segunda rodada](evidencias-rodada-2.md).

## Aplicação embutida e sessão

A aplicação de jurisprudência é um módulo JavaScript separado no iframe. O bundle carregado contém componentes React e hooks de consulta/mutação com cache. As requisições partem desse módulo para `https://api-jurisprudencias.jusfy.com.br`.

O protocolo de mensagens usa `jusfy-juris/v1`. O receptor aceita mensagens das origens da plataforma de produção e de um frontend de desenvolvimento declarado. Init recebe um token, grava-o em `localStorage` sob `jusfy-juris/user-token` e muda a versão de identidade. As requisições passam esse token como Bearer. Nenhum valor de token ou storage foi lido ou registrado na investigação.

O wrapper da rota fornece callbacks para init, set-query e run-search. O código geral também declara set-filters e theme, mas a rota observada não fornece callbacks para esses dois. Os eventos de saída incluem ready, resize, analytics, abertura externa e encaminhamento ao JusGPT. Esses nomes são contratos estáticos; seu funcionamento integral com o app pai não foi ensaiado.

A busca por peça usa diretamente os endpoints de upload e recomendação. O modo iframe não escolhe outro pipeline de documento e não envia seu conteúdo à plataforma por postMessage. O banner que abre a IA é uma ação separada.

## Pesquisa por documento

### Seleção e validação

O handler examina somente o primeiro arquivo selecionado ou arrastado. Obtém a extensão do nome, aceita PDF, DOC e DOCX e rejeita tamanho acima de `10 × 1024 × 1024` bytes. Portanto o limite implementado é 10 MiB, embora a UI diga 10 MB. A seleção válida substitui o estado por uma lista com esse único arquivo.

A validação local usa nome e tamanho. Não valida o MIME real ou o conteúdo do arquivo. Arquivos adicionais no mesmo drop são ignorados. Não há conversão de DOC/DOCX, leitura de texto, codificação base64 ou extração de PDF nesse caminho do cliente. A compatibilidade real do servidor com cada formato ainda precisa de um envio controlado.

### Upload

Ao iniciar a busca, o handler muda a tela para resultados por documento e executa uma mutação. A primeira chamada é `POST /ai/upload`, com Authorization e um FormData que recebe o File original no campo `files`. O navegador define o content-type multipart e seu boundary.

O helper consome `documents` da resposta JSON. O ensaio confirmou os campos `filename`, `gcs_uri`, `mime_type` e `size`. A URI retornada usa esquema gs. O próximo helper utiliza `gcs_uri` e `mime_type`. Isso indica uma referência de objeto de storage, sem comprovar provedor de modelo, arquitetura completa de armazenamento ou retenção.

### Recomendação

A segunda chamada é `POST /ai/recommend`, com Authorization e content-type JSON. A entrada contém uma lista `documents` com URI e MIME de cada referência retornada pelo upload, além do `hint` opcional. O MIME assume PDF quando a resposta de upload não o informa. Espaços em branco no contexto são removidos; contexto vazio é omitido na serialização.

A consulta temática e os filtros da tela não entram nesse request. O contexto opcional pertence à operação de recomendação, não à montagem de parâmetros do GET de pesquisa comum.

O cliente aguarda o JSON dessa chamada e consome `hits` e `total`. Não há streaming de texto, consulta periódica a job ou paginação de recomendações nessa implementação do cliente. Isso não demonstra que o servidor trabalha sem etapas internas ou jobs.

### Apresentação

Cada hit passa pelo mesmo normalizador e cartão usado para julgados. O normalizador obtém tribunal, tipo, classe/assunto, identificadores, relator, órgão, datas, ementa, highlights e endereço do inteiro teor. A tela apresenta a contagem e todos os hits recebidos, com query vazia e variante base do cartão.

O frontend não recebe, nas propriedades que essa tela consome, uma explicação obrigatória de pertinência ou evidências extraídas da peça. No ensaio, a resposta também trouxe `page`, `size` e `ai`, com três consultas, searches 3 e pool 40. Esse caminho da UI não apresenta o objeto ai. Os metadados revelam consultas e contagens reportadas, sem estabelecer as etapas internas de ranking.

### Erros, repetição e saída

O cliente reconhece erros de autenticação, limite de uso, indisponibilidade da IA, arquivo grande, quantidade de arquivos, formato, ausência de documentos e referências inválidas. Algumas falhas têm mensagens próprias; falhas gerais de upload ou recomendação viram mensagem genérica e ação de tentar novamente.

Uma repetição pelo usuário executa upload e recomendação novamente. Os helpers aceitam AbortSignal, mas a mutação não fornece um sinal. Voltar reseta a observação da mutação e o estado da tela, sem abortar a requisição. Não há cancelamento de rede conectado a esse fluxo. A configuração de mutação não adiciona retries automáticos.

O helper lê cabeçalhos de limite e saldo de requisições quando presentes, mas a tela de resultados por documento não apresenta essa informação. A frase sobre consumo de conversa é copy da UI; momento de débito, contabilização, estorno e limites efetivos permanecem desconhecidos.

## Pesquisa direta, filtros e datas

A pesquisa direta envia GET `/search`, com parâmetros de tema, tribunais repetidos, tipos repetidos, datas, ordem, página e tamanho. Há helpers para classe, comarca, relator, campo de data e client_id; a chamada comum só encaminha o subconjunto conectado à tela. A existência do helper não prova um filtro utilizável na UI.

O mapeamento efetivo dos grupos é:

| Grupo da UI | Códigos enviados |
| --- | --- |
| Acórdãos | `acordao` |
| Decisões | `decisao_monocratica`, `decisao_terminativa` |
| Sentenças | `sentenca` |

Tipos como acórdão de turma recursal e admissibilidade aparecem nas facetas, mas não são incluídos explicitamente nesses grupos. Essa é a semântica recuperada do cliente, não uma recomendação de agrupamento para o Lume.

Mais recentes envia `sort=date`; relevância omite sort. A chamada comum não informa `date_field`, embora o helper suporte esse parâmetro. O campo efetivamente filtrado e ordenado continua dependendo do padrão do servidor. Períodos relativos calculam apenas a data inicial; o intervalo explícito envia os dois limites.

A consulta tem cache por tema, filtros, página e ordem, com frescor de cinco minutos e sem atualização por foco da janela. A lista percorre os hits na ordem recebida e não calcula ranking no cliente. Pontuações, pesos, mecanismo lexical/semântico e desempate do servidor continuam desconhecidos.

O componente calcula o número de páginas pelo total dividido por 20. Não estabelece teto adicional. O tratamento de erros conhece `pagination_too_deep`, mas o limite do servidor não é declarado e a UI de busca mostra erro genérico nesse caso.

## Cópia, destaques e histórico

A cópia usa a ementa integral normalizada, seguida da referência formatada, não o fragmento destacado. A referência compõe tribunal, tipo, número, UF quando disponível, relator, julgamento, órgão e publicação. O identificador prefere número de processo, depois registro, depois identificador de acórdão. Campos ausentes não recebem tratamento inteiramente uniforme; tipo ausente assume Acórdão no normalizador.

O código injeta highlights e ementa_highlight como HTML. Não foi encontrado sanitizador no caminho local recuperado. Isso não comprova conteúdo malicioso ou ausência de escape no servidor. O Lume deve manter renderização de texto e marcações permitidas, conforme seu plano.

O inteiro teor recebe fallback entre URL de inteiro teor, URL oficial e ementa. O handler só abre valores iniciados por HTTP/HTTPS. A ementa usada como fallback normalmente não satisfaz esse teste.

O histórico busca 50 registros de uma vez e apresenta cinco inicialmente. Ver mais expande os registros já recebidos. Seu clique repassa apenas o termo para iniciar uma busca. Os filtros gravados não são reaplicados pelo handler. A primeira rodada reabriu uma busca cujos filtros eram padrão e, por isso, não demonstrou restauração de filtros. Essa correção não invalida a captura anterior, mas limita sua interpretação.

O histórico tem chave de cache fixa e é invalidado quando a identidade muda. A chave da busca não inclui identidade, e o trecho conferido não faz a mesma invalidação. Eventual reutilização após troca de usuário é uma hipótese estática, não um comportamento testado; não foi feito ensaio com outras contas.

## O que foi possível descobrir sobre o corpus

A [política publicada pela Jusfy, seção 6.1](https://jusfy.com.br/wp-content/uploads/2026/02/Jusfy-Politica-de-Privacidade-Atualizada.pdf) descreve extração automatizada de fontes públicas, incluindo diários e dados de tribunais. É uma descrição geral da plataforma, datada de fevereiro de 2026; não identifica os conectores, o fornecedor ou a operação deste corpus de jurisprudência.

O [manual oficial](https://help.jusfy.com.br/manual-de-uso-jurisprud%C3%AAncia) descreve uso da peça para dirigir a pesquisa, sem publicar algoritmo ou provedor. Isso corrobora o objetivo do fluxo, não seu funcionamento interno.

O bundle inclui um painel que consome contagens e métricas de `/stats`, inclusive referências textuais a buscas no ES. A investigação não abriu esse painel nem chamou seu endpoint. A expressão é um indício de nomenclatura de índice, insuficiente para afirmar Elasticsearch, BM25, vetores ou pesos de ranking.

São desconhecidos a aquisição tribunal por tribunal, a atualização, a deduplicação, os filtros de admissão, o vínculo entre ementa e inteiro teor e o tratamento de dados retirados ou corrigidos. A fonte do frontend não pode revelar código que executa somente no servidor.

## Como aplicar ao Lume

O mecanismo confirmado permite projetar uma entrada por documento que reutiliza infraestrutura existente: seleção autorizada de uma versão, referência ao documento, contexto opcional, operação de recomendação e resultados com identidade e material rastreáveis. O Lume pode usar seu storage e seus modelos configurados, sem reproduzir os hosts ou tokens da Jusfy.

A extração de questões, recuperação no acervo e avaliação são escolhas do Lume, não etapas internas recuperadas da Jusfy. Devem preservar fatos do caso separados de precedentes e manter a revisão humana de citações.

O contrato do Lume deve incluir retomada idempotente, reaproveitamento de upload, cancelamento conectado ao job/requisição e critérios/versões fixados. Seu histórico já restaura os filtros da pesquisa. A comparação não justifica substituir esses comportamentos pelos mais simples encontrados no concorrente.
