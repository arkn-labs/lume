# Comportamento da pesquisa de jurisprudência da Jusfy

As observações abaixo correspondem à sessão autenticada de 13/10/2026. Referências B identificam inspeções do navegador e R identifica a análise REA do HAR, conforme o [registro de evidências](evidencias.md). Uma opção apresentada pela UI não comprova cobertura completa de sua fonte.

A [continuação por análise do frontend](implementacao-jusfy.md) complementa estas observações. Em particular, o handler do histórico reusa somente o termo, os grupos de tipos têm mapeamento limitado e a busca por peça chama upload e recomendação. Esses achados são estáticos, não novos ensaios de execução.

## Entrada e organização

A rota principal mantém a navegação da plataforma. O conteúdo de jurisprudência fica no iframe com título `Jurisprudência Jusfy`, carregado de `https://jusfy-jurisprudencia.jusfy.com.br/jurisprudencia/`. As consultas de dados usam outro host, `https://api-jurisprudencias.jusfy.com.br`. A separação de origens e o iframe são observados. A primeira rodada não estabeleceu a tecnologia do frontend; a continuação confirmou componentes React no bundle. A arquitetura interna do servidor permanece desconhecida. B01 e R, registros 0 a 8.

A tela inicial contém título, sugestão de feedback, banner que direciona à IA, seletor entre pesquisa por tema e por peça, formulário e histórico. O banner anuncia ausência de alucinação e mais de 50 milhões de jurisprudências. Esses são enunciados comerciais da página, sem comprovação nesta investigação. [Captura inicial](evidencias/01-inicial.jpg).

## Pesquisa por tema

O campo aceita texto sobre tese, tema, palavra-chave ou número de processo. O botão Buscar e a tecla Enter iniciaram a consulta. A página permanece em `/jurisprudencia`; a URL externa não passou a conter os termos ou os filtros.

Após a busca, o banner e o seletor de modos cedem espaço ao formulário compacto, ao botão Voltar e aos resultados. Durante a consulta aparece uma mensagem de carregamento. Ao terminar, a tela informa o tema, a quantidade mostrada e o total reportado pela API. B03 e R0.

Na amostra `dano moral negativação indevida`, a API informou 1.735.550 resultados e entregou 20 na primeira página. Essa contagem é uma resposta do serviço, sem verificação independente de identidade, duplicação, relevância ou cobertura. [Resultados](evidencias/03-resultados.jpg).

A consulta pelo número `1001574-26.2023.8.26.0587`, obtido de um resultado anterior, retornou um registro do TJSP com o mesmo número. Isso confirma esse caso de busca por número, sem estabelecer suporte a todas as variações de formatação. [Inspeção por número](evidencias/busca-numero.txt) e R7.

## Filtros

Há um painel Filtros e atalhos de tipo, tribunal e período junto ao campo. O painel contém tipo de julgado, tribunal, período e ordem. Sua descrição menciona área, mas não foi apresentado um controle específico de área. [Painel desktop](evidencias/02-filtros.jpg).

Os tipos apresentados são Todos os julgados, Acórdãos, Decisões e Sentenças. A seleção usa checkboxes e permite limpar a seleção. O comportamento de Acórdãos foi confirmado na rede como `decision_type=acordao`. O mapeamento de Decisões e Sentenças não foi exercitado. Os tipos detalhados do endpoint de facetas não correspondem um a um aos três nomes da UI.

Tribunais usam seleção múltipla. Todos os tribunais seleciona o conjunto; os grupos podem expandir e recolher, e há limpeza da seleção. São apresentados STF, STJ, TST, CSJT, TSE e grupos de TJs, TRFs, TRTs, TREs e TJMs. TJs incluem algumas turmas recursais com sufixo `-TR`. A seleção STJ e STF gerou dois parâmetros `court`, confirmando múltipla seleção. B02, B05 e R4.

TJRO, STM, CJF, CNJ, TNU e TCU aparecem desabilitados com indicação de disponibilidade futura. A [lista expandida](evidencias/tribunais-expandidos.txt) conserva o inventário. O endpoint de facetas retornou 97 códigos de tribunal, o que comprova apenas o catálogo devolvido pelo serviço.

As opções de período são qualquer data, último mês, último ano, últimos 2, 3 ou 5 anos e período explícito. O período explícito abre outro diálogo com data inicial, data final, Cancelar e Filtrar. Filtrar aparece desabilitado antes de preencher as datas. Últimos 5 anos gerou `from=2021-10-13` na data da inspeção. O intervalo preenchido gerou `from=2026-01-01` e `to=2026-07-31`. A inclusão dos limites e a escolha entre data de julgamento e publicação não foram demonstradas.

A ordem apresenta Mais relevantes e Mais recentes. A ordenação recente enviou `sort=date`; a pesquisa padrão omitiu `sort`. A fórmula de relevância e a data efetivamente usada para ordenar permanecem desconhecidas.

Aplicar filtros inicia outra consulta e volta à primeira página. No atalho de tribunal, marcar STF com STJ já selecionado também iniciou outra consulta, sem botão de aplicação. A UI mostra resumo dos filtros, contador de categorias alteradas, restauração individual e Restaurar geral. Quatro categorias alteradas produziram o contador 4, embora ordem não tenha um atalho próprio. B05 e R3 a R5.

## Resultado e leitura

Cada resultado é um artigo com tribunal, tipo, datas disponíveis, título com classe ou assunto, trechos encontrados, citação, botão de cópia e link Inteiro teor. Algumas respostas não têm datas, relator ou órgão completos. A UI omite algumas datas ausentes; uma citação da amostra ainda exibiu relator e órgão vazios. B03.

Os trechos identificam o campo encontrado, por exemplo ementa ou classe/assunto, e destacam os termos. A resposta já contém o texto da ementa e os destaques. Ver ementa completa expande o texto no mesmo artigo e muda para Ocultar ementa completa. Não foi observada uma requisição adicional de detalhe nessa expansão. [Ementa expandida](evidencias/04-ementa-expandida.jpg) e R0.

Na consulta por número, que não recebeu trechos destacados para os termos do tema, a UI mostrou diretamente a ementa. Esse caso ajuda a distinguir a ementa completa dos fragmentos de busca.

Inteiro teor aponta para o tribunal, não para um leitor interno observado da Jusfy. Na amostra, os destinos incluem arquivo do TJSP, inteiro teor do STJ e páginas de outros tribunais. Um resultado do TJES apontou à página geral de consulta. A presença do link não demonstra disponibilidade de arquivo, ausência de captcha ou obtenção de inteiro teor. Os links foram inspecionados e não abertos.

O botão Copiar ementa está presente, mas não foi acionado. Não estão confirmados o conteúdo exato copiado, a inclusão da citação ou o feedback de sucesso.

## Paginação

A API usa páginas começando em zero e tamanho 20. A UI apresenta números começando em um, primeiras e últimas páginas, navegação anterior e seguinte e reticências. Na primeira página, primeira/anterior ficam desabilitados. Próxima página trocou `page=0` por `page=1` e preservou a consulta. B04 e R1.

A troca de página substitui o lote visível e apresenta novamente o carregamento. Não foi feito percurso até a última página ou ensaio de cliques concorrentes. Não é possível concluir a consistência do ranking quando o índice muda.

## Histórico

O histórico inicialmente estava vazio. Após as consultas, o serviço retornou seis entradas com termo, filtros e data. A tela mostra cinco entradas e Ver mais. Cada combinação de filtros exercitada gerou uma entrada; a segunda página não apareceu como pesquisa adicional na resposta capturada. B07 e R8.

O histórico carrega depois da tela. Um instante de estado vazio antes da lista não demonstrou perda de dados. Reabrir a busca pelo número reaplicou o termo e apresentou o mesmo registro, inclusive na visualização mobile. Essa amostra tinha filtros padrão. O código recuperado depois confirmou que o clique não restaura filtros e que Ver mais expande os registros já recebidos. A política de deduplicação continua desconhecida.

Não foram realizados testes com outra conta. A presença de Authorization nas requisições demonstra contexto autenticado, mas não comprova as regras internas de isolamento do histórico.

## Busca pela peça

O modo orienta enviar uma petição ou peça, em vez do processo inteiro. Tem uma área para selecionar ou arrastar um arquivo e um campo de contexto opcional. O input é de arquivo único e possui `accept=.pdf,.doc,.docx`. A página anuncia limite de 10 MB. Buscar jurisprudências para a minha peça está desabilitado sem documento. B08 e [formulário desktop](evidencias/07-busca-peca.jpg).

A página informa que a IA faz a análise e a curadoria, e que cada envio conta como uma conversa iniciada. Na primeira rodada não houve seleção nem envio de arquivo e nenhum endpoint de upload foi inferido. A continuação recuperou a validação local por extensão/tamanho, o transporte e os consumidores de resultados no código. Após resolver o bloqueio da extensão, o [ensaio sintético](ensaio-documento.md) confirmou o envio e vinte resultados, com três consultas informadas na resposta. Retenção, parser/OCR, algoritmo de consultas/ranking, validação no servidor e débito de quota permanecem desconhecidos.

## Desktop, mobile e teclado

Em 1536 × 816, há navegação lateral estreita, conteúdo central amplo, fundo claro acinzentado, blocos brancos arredondados e ações verdes. O banner tem fundo pêssego e ação laranja. Os resultados usam cartões com indicação verde lateral, citações em itálico e ações ao final.

Com override mobile solicitado de 390 × 844, a navegação lateral vira cabeçalho com menu, o título quebra em linhas, os controles se reorganizam e os cartões ficam em uma coluna. As imagens exportadas têm 390 × 843. A ilustração do banner deixa de aparecer. Os textos do seletor de modos quebram em várias linhas. [Peça no mobile](evidencias/08-peca-mobile.jpg) e [resultado no mobile](evidencias/09-resultados-mobile.jpg).

O painel Filtros ocupa a área abaixo do cabeçalho no mobile, com campos empilhados e ações visíveis. A [captura estável do painel](evidencias/10-filtros-mobile.jpg) foi feita após a transição; uma captura intermediária foi substituída. O widget flutuante de WhatsApp permanece sobre o conteúdo.

Enter confirmou envio da pesquisa e Escape fechou o seletor rápido de tribunais. Não houve auditoria completa de foco, leitor de tela ou contrastes. Alguns checkboxes de tipo apareceram sem nome na árvore de acessibilidade, e o botão de fechamento usa Close. Esses detalhes são observações, não padrões a reproduzir no Lume.

## Limites relevantes para a reconstrução

O comportamento externo não revela origem integral do corpus, cadência de atualização, deduplicação, campos de ranking, motor de busca, custos, controle de plano ou arquitetura de ingestão. Falhas de rede e envio de peça não foram provocados. Não foram acessadas outras áreas da conta, enviados feedbacks ou acionado o banner da IA.

Para implementar equivalência no Lume, filtros e apresentação podem usar a infraestrutura atual. A abrangência do corpus e a busca por documento exigem contratos e critérios próprios, definidos no [plano](plano.md).
