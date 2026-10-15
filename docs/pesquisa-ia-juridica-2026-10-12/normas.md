# Regras e governança para um catálogo de modelos jurídicos brasileiros

Pesquisa consultada em 12/10/2026. Escopo: treinamento de especialistas em pt-BR, uso no Lume e fornecimento de APIs a outras legaltechs. Fontes primárias oficiais brasileiras e termos dos fornecedores. As recomendações de arquitetura abaixo são propostas nossas; não equivalem a certificação regulatória ou parecer jurídico sobre um contrato ou dataset concreto.

## Resultado que muda a estratégia

O caminho mais defensável é vender funções assistivas mensuráveis, com fontes, supervisão efetiva e dados separados por cliente. O produto pode organizar, extrair, recuperar, resumir e preparar minutas para revisão. A decisão jurídica, a responsabilidade profissional e a autorização de ações externas precisam permanecer identificáveis.

Há quatro fatos que merecem entrar no painel do negócio:

1. Dados públicos não são automaticamente um corpus autorizado para treinamento comercial. A API pública e as bases abertas do DataJud têm restrições comerciais expressas. O escopo é esse canal de disponibilização, não todas as decisões judiciais existentes.
2. A recomendação final da OAB contempla informação escrita e consentimento informado assinado do cliente para o uso de IA. Isso é uma recomendação profissional específica e não significa que consentimento seja a única base legal da LGPD.
3. A OAB-SP ajuizou ação contra a Enter em 07/10/2026, e a OABRJ pediu ingresso em 09/10/2026. É uma controvérsia judicial recente sobre supervisão e dados, não uma proibição geral de IA já julgada.
4. Comprar respostas de APIs não confere automaticamente o direito de usá-las para treinar modelos revendidos. OpenAI, Anthropic e xAI impõem restrições relevantes; o termo atual da DeepSeek admite treinamento de outros modelos.

Os detalhes, o status e as fontes desses fatos estão abaixo.

## O que é lei, regra profissional, recomendação ou proposta

| Instrumento | Natureza e alcance | Estado verificado |
| --- | --- | --- |
| [LGPD, Lei 13.709/2018](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) | Lei nacional sobre tratamento de dados pessoais. | Vigente, texto compilado. |
| [Estatuto da Advocacia, Lei 8.906/1994](https://www.planalto.gov.br/ccivil_03/leis/l8906.htm) | Lei sobre exercício profissional, atividades privativas e responsabilidade. | Vigente, texto compilado. |
| [Código de Ética, Resolução CFOAB 02/2015](https://www.oab.org.br/leisnormas/legislacao/resolucoes/02-2015) | Regra profissional para inscritos na OAB. | Página oficial inclui alterações posteriores. |
| [Provimento CFOAB 205/2021](https://www.oab.org.br/leisnormas/legislacao/provimentos/205-2021) | Regra profissional sobre publicidade da advocacia. | Texto oficial consultado; revisão anunciada não deve ser tratada como norma aprovada. |
| [Recomendação CFOAB 001/2024, versão final](https://s.oab.org.br/arquivos/2024/11/80a03f8d-e4cb-4bac-a3ea-357009f77d3f.pdf) | Orientação profissional sobre IA generativa. | Aprovada em 11/11/2024, divulgada em 13/11/2024. |
| [Resolução CNJ 615/2025](https://atos.cnj.jus.br/atos/detalhar/6001), alterada pela [674/2026](https://atos.cnj.jus.br/files/original1224352026032669c525831ce70.pdf) | Norma de desenvolvimento, utilização e governança de IA no Poder Judiciário. | Não usar apenas a redação original de 2025. |
| [ANPD 19/2024](https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd/resolucao-cd-anpd-no-19-de-23-de-agosto-de-2024) e [32/2026](https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd) | Regulamento de transferência internacional e reconhecimento de adequação da UE. | A ANPD lista 19/2024 vigente com retificação de 18/08/2025 e 32/2026 vigente. |
| [PL 2338/2023 na Câmara](https://www.camara.leg.br/proposicoesWeb/fichadetramitacao?idProposicao=2487262) | Projeto de lei sobre IA. | Aguardando parecer do relator na comissão especial; últimas ações listadas incluem apensações em 02/09/2026. Não é lei vigente. |

## OAB: requisitos para a experiência do advogado

O Estatuto reserva, entre outras atividades, consultoria, assessoria e direção jurídicas à advocacia. Prevê responsabilidade por atos praticados com dolo ou culpa e infração por violar sigilo profissional sem justa causa. O Código de Ética trata o sigilo como dever independente de pedido do cliente e presume confidenciais as comunicações entre ambos. Seu art. 3º-A também exige perspectiva interseccional de gênero e raça. [Estatuto, arts. 1º, 32 e 34](https://www.planalto.gov.br/ccivil_03/leis/l8906.htm), [Código de Ética, arts. 3º-A e 35 a 37](https://www.oab.org.br/leisnormas/legislacao/resolucoes/02-2015).

A versão final da Recomendação 001/2024, nas páginas 12 a 15 do PDF, orienta:

- selecionar fornecedores que protejam os dados e possibilitem impedir seu uso em treinamento;
- não delegar julgamento profissional ou atividade privativa sem supervisão humana;
- verificar doutrina, jurisprudência e fatos, revisando integralmente saídas antes de apresentação judicial;
- supervisionar a equipe, instituir política de uso e capacitá-la;
- identificar o chatbot como máquina e preservar o atendimento humano;
- informar por escrito propósito, limitações, riscos e proteção de dados, obter consentimento informado assinado e respeitar a recusa do cliente.

Os itens 4.1.1 a 4.3.4 são mais específicos que uma simples recomendação genérica de transparência. Essa orientação não cria, por si, uma sanção autônoma nem transforma consentimento em base universal da LGPD. [Documento final](https://s.oab.org.br/arquivos/2024/11/80a03f8d-e4cb-4bac-a3ea-357009f77d3f.pdf), [explicação do CFOAB sobre o caráter da recomendação](https://www.oab.org.br/noticia/62711/confira-versao-final-da-recomendacao-do-cfoab-sobre-o-uso-de-ia-na-pratica-juridica).

Proposta de produto: permitir que o escritório registre seu aviso/termo e a escolha do cliente. A permissão para utilizar IA no atendimento de um caso deve ser distinta de uma autorização para incluir dados no corpus de um modelo comercial compartilhado. Um aceite do advogado também não resolve automaticamente os direitos de todos os terceiros citados nos autos.

### Publicidade e atendimento

O Provimento 205/2021 exige publicidade informativa, sóbria e verdadeira, vedando captação indevida, promessa de resultados e determinadas menções a honorários, descontos ou casos concretos para oferta profissional. O anexo admite chatbot para comunicação inicial, preservando pessoalidade, decisão e responsabilidade do advogado. [Texto e anexo oficiais](https://www.oab.org.br/leisnormas/legislacao/provimentos/205-2021).

O CFOAB criou grupo de revisão e divulgou propostas. Nas fontes consultadas não confirmei ato substitutivo promulgado até o corte; proposta de atualização não altera a regra aplicada ao treinamento. [Grupo de revisão](https://www.oab.org.br/noticia/63140/grupo-de-trabalho-da-oab-atualizara-normas-sobre-publicidade-na-advocacia), [propostas de outubro de 2025](https://s.oab.org.br/arquivos/2025/10/b0a81d83-3467-41bf-8eed-083a117267cb.pdf).

Um especialista de marketing pode sinalizar promessa de êxito, urgência artificial, indução ao litígio, exposição de caso ou publicidade incompatível, citando a regra relevante e encaminhando ambiguidades ao advogado. A publicidade do fornecedor de software e a publicidade de serviços advocatícios têm enquadramentos distintos; não atribuir automaticamente todas as restrições profissionais ao anúncio de uma API B2B.

### Controvérsia Enter em outubro de 2026

Segundo notícia institucional de 07/10/2026, a OAB-SP ajuizou ação contra a Enter, voltada a departamentos jurídicos de grandes litigantes. Questiona análise de autos, definição de estratégia e minutas em escala sem participação efetiva da advocacia. Pediu liminar sobre preservação de provas, publicidade substitutiva do advogado e contratações sem responsável/revisão registrados. No mérito, pede supervisão auditável, fontes, possibilidade de recusa, auditoria e proteção dos dados. Também questiona classificação automatizada de litigantes e eventual aproveitamento de peças, teses e estratégias para beneficiar outros clientes. A notícia relata pedidos da autora; não confirma concessão de liminar ou procedência. [OAB-SP, notícia de 07/10/2026](https://www.oabsp.org.br/jornaldaadvocacia/26-10-07-1742-oab-sp-aciona-justica-contra-empresa-de-ia-para-estabelecer-limites-a-automacao-e-proteger-atividades-privativas-da-advocacia).

Em 09/10/2026, a OABRJ pediu ingresso como litisconsorte ativo na ação, na 4ª Vara Cível Federal de São Paulo. Aderiu aos pedidos e fundamentos da OAB-SP. [OABRJ](https://www.oabrj.org.br/noticias/oabrj-vai-justica-defender-limites-ao-uso-ia-atividades-privativas-advocacia).

Implicação estratégica proposta: revisão não pode ser um botão simbólico. Registrar advogado responsável, fontes disponíveis, versão entregue, alterações e aceite/recusa; permitir tempo e condições de análise. Evitar a promessa comercial de advocacia totalmente autônoma. Não apresentar a ação ainda em discussão como obrigação adicional já fixada por sentença.

## CNJ: separar a advocacia privada da venda ao Judiciário

A 615/2025 regula o uso pelo Poder Judiciário e seus desenvolvedores/fornecedores nesse contexto. Inclui classificação de risco, supervisão, curadoria representativa, proteção de dados, registro no Sinapses e avaliação de impacto para soluções de alto risco. Os arts. 7º e 20 impõem cautelas específicas sobre dados sigilosos em treino. O art. 20 condiciona treino com dados de usuários judiciais às bases legais e finalidades autorizadas. O art. 19 contém requisitos e exceções para ferramentas externas; não reduzir a norma a um veto absoluto a qualquer nuvem. O anexo diferencia extração/classificação/resumo e textos de apoio supervisionados de tarefas decisórias de maior risco. O modelo sozinho não determina a classificação; a finalidade e o grau de autonomia importam. [Texto consolidado CNJ](https://atos.cnj.jus.br/atos/detalhar/6001).

A 674/2026 alterou a composição do Comitê no art. 15, incluindo três conselheiros titulares e o encarregado de dados do CNJ. Não instituiu uma nova autorização geral para treino comercial. [674/2026](https://atos.cnj.jus.br/files/original1224352026032669c525831ce70.pdf).

Para escritórios privados, usar essa governança como referência de qualidade, sem declarar que todo Lume precisa de registro no Sinapses. Se o catálogo passar a servir tribunais, construir uma trilha de contratação própria: escopo e risco por endpoint, avaliação de impacto quando aplicável, documentação auditável e requisitos contratuais do tribunal. A regra judiciária não autoriza aproveitar documentos sigilosos de clientes privados.

## LGPD: treino de produto e operação de um caso são finalidades diferentes

Dados comuns podem ter bases como contrato, exercício regular de direitos ou consentimento; dados sensíveis exigem hipótese do art. 11. O art. 7º, VI, trata do exercício de direitos em processos; o art. 11, II, d, também contempla exercício regular de direitos, inclusive em contrato. Isso não autoriza automaticamente reutilização para treinamento de um catálogo vendido a terceiros. A escolha de base depende da operação e finalidade. Há ainda vedação específica ao compartilhamento de dados sensíveis de saúde entre controladores para vantagem econômica, com exceções legais. [LGPD, arts. 6º, 7º e 11](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm).

Legítimo interesse se limita a dados não sensíveis e exige finalidade concreta, necessidade, consideração da expectativa do titular e balanceamento com salvaguardas. Chamar o produto de pesquisa não basta para usar a hipótese reservada a órgão de pesquisa; o guia distingue empresas e instituições qualificadas. [Guia de legítimo interesse e explicação ANPD](https://www.gov.br/anpd/pt-br/assuntos/noticias/anpd-lanca-guia-orientativo-sobre-legitimo-interesse), [guia sobre estudos e pesquisas](https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/web-guia-anpd-tratamento-de-dados-para-fins-academicos.pdf).

Dados disponíveis publicamente também se submetem à LGPD. A finalidade, a boa-fé e o interesse público da publicação precisam ser considerados. Disponibilização por tribunal não equivale, por si, a publicação voluntária pelo titular. [ANPD, perguntas 2.5 a 2.6](https://www.gov.br/anpd/pt-br/acesso-a-informacao/perguntas-frequentes).

O caso Meta mostra aplicação prática: a ANPD suspendeu tratamento para treino e permitiu retomada condicionada a medidas de transparência, exercício de direitos e proteção de menores. É um precedente administrativo específico, não uma licença geral nem uma proibição universal de treinar IA. [ANPD, retomada condicionada de 30/08/2024](https://www.gov.br/anpd/pt-br/assuntos/noticias/meta-cumpre-exigencias-da-anpd-e-podera-retomar-com-restricoes-o-uso-de-dados-pessoais-para-treinamento-de-inteligencia-artificial).

### Anonimização, embeddings e checkpoints

A ANPD trata anonimização como processo contextual e contínuo, com avaliação dos meios e esforços razoáveis de reidentificação. A transformação inicial também é tratamento de dados pessoais. Não é obrigatório anonimizar qualquer operação, mas não se deve chamar remoção de nome/CPF de garantia de anonimato. [Estudo técnico ANPD](https://www.gov.br/anpd/pt-br/centrais-de-conteudo/documentos-tecnicos-orientativos/estudo_tecnico_sobre_anonimizacao_de_dados_na_lgpd___analise_juridica.pdf).

Há evidência técnica de extração de trechos memorizados em LLMs e de recuperação de texto e informações pessoais a partir de embeddings. Esses estudos demonstram a existência do risco; seus resultados não medem Gemma ou o dataset do Lume. [Carlini et al., USENIX 2021](https://arxiv.org/abs/2012.07805), [Morris et al., EMNLP 2023](https://aclanthology.org/2023.emnlp-main.765/).

Proposta: tratar texto, vetores, caches, adaptadores e checkpoints potencialmente identificáveis como ativos protegidos. Avaliar números de processo, datas, municípios, fatos raros, parentesco e combinações indiretas. Um caso sintético baseado em um caso privado pode conservar informações identificáveis. Transformar o texto em embedding ou em peso de modelo não resolve os direitos sobre a origem.

### Papéis, direitos e retenção

A ANPD distingue quem decide finalidades e elementos essenciais, controlador, de quem processa sob instruções, operador. A qualificação depende dos fatos de cada operação. [Guia de agentes](https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/guia_agentes_de_tratamento_e_encarregado___defeso_eleitoral.pdf).

Aplicação proposta: no processamento de documentos para o escritório, Lume/serviço pode ser operador e o host suboperador. Se a empresa decide reaproveitar documentos para seu catálogo, essa finalidade própria exige nova análise de controle e base legal. Não resolver os papéis apenas com o rótulo escolhido no contrato.

Titulares têm direitos de informação, acesso, correção, bloqueio/eliminação de tratamento irregular ou excessivo e, quando aplicável, revogação e eliminação dos dados tratados com consentimento. O art. 20 contempla revisão de decisões exclusivamente automatizadas que afetem interesses, sem impor revisão humana universal para todo resumo de documento. [ANPD, direitos dos titulares](https://www.gov.br/anpd/pt-br/assuntos/titular-de-dados/direito-dos-titulares).

A conservação após o término exige enquadramento nas hipóteses legais; não há prazo único aplicável a todo log jurídico. [ANPD, perguntas sobre término e conservação](https://www.gov.br/anpd/pt-br/acesso-a-informacao/perguntas-frequentes).

Proposta: definir retenção diferente para originais de caso, logs mínimos de auditoria, prompts temporários e datasets. Manter linhagem por exemplo e versão para localizar remoções. Uma exclusão do dataset não prova esquecimento pelo modelo já treinado; prever suspensão da versão, análise de extração e, quando necessário, novo treino. Não prometer remoção perfeita de pesos sem evidência.

## DataJud: uma restrição específica que afeta o plano comercial

A API pública fornece metadados processuais; não presumir que fornece o inteiro teor de todo processo. [Portal API DataJud](https://www.cnj.jus.br/sistemas/datajud/api-publica/).

A Portaria 374/2026, publicada em 19/08/2026, substitui o art. 4º da Portaria 160/2020. O caput abrange dados da API pública e bases em formato aberto do DataJud. O § 2º prevê fins legais, não comerciais e autorizados; o § 3º veda modificação, distribuição, venda ou qualquer exploração comercial dos dados. O § 5º exige citar CNJ/DataJud. O PDF da alteração não contém exceção comercial expressa. Isso não descreve as condições de todo acesso restrito nem de decisões obtidas em outras fontes. [PDF integral primário hospedado pelo STJ](https://www.stj.jus.br/internet_docs/biblioteca/clippinglegislacao/Prt_374_2026_CNJ.pdf), [texto consolidado CNJ](https://atos.cnj.jus.br/atos/detalhar/3453).

A wiki atual cita o termo V1.2 e reitera restrições à exploração comercial da API e das informações derivadas. O antigo V1.1 mencionava autorização prévia escrita do CNJ; não presumir que essa redação antiga prevalece sobre a portaria atual. [Wiki e termo atual](https://datajud-wiki.cnj.jus.br/api-publica/termo-uso/), [termo antigo V1.1](https://formularios.cnj.jus.br/wp-content/uploads/2023/05/Termos-de-uso-api-publica-V1.1.pdf).

Inferência jurídica a validar: treino de pesos destinados a venda pode configurar exploração comercial ou uso derivado. Portanto, não tratar DataJud como corpus comercial autorizado antes de avaliação específica e eventual autorização válida. Também não afirmar que essa restrição proíbe todo treinamento com decisões judiciais. Alternativas incluem acervos obtidos por canal/licença adequados e datasets próprios sem conteúdo restrito.

## Direitos autorais e direitos sobre o corpus

A Lei 9.610/1998 exclui leis, regulamentos, decisões judiciais e demais atos oficiais da proteção autoral. Protege, porém, criações e compilações originais; a proteção de uma base não abrange automaticamente os dados em si. Reproduzir ou utilizar obras protegidas depende de autorização ou exceção aplicável. A lei não estabelece uma autorização geral expressa para minerar qualquer conteúdo em treinamento comercial. [Arts. 7º, 8º e 29](https://www.planalto.gov.br/ccivil_03/leis/l9610.htm).

Aplicação proposta: separar texto oficial da decisão de ementa editorial, comentário doutrinário, anotação, seleção de acervo e peça de advogado. A presença de uma peça nos autos não transforma sua redação em ato oficial. Verificar licença da coleção e direitos de autores antes de ingestão. O cliente pode autorizar tratamento de seus dados e ainda não ter todos os direitos autorais sobre documentos anexos. A disponibilidade pública também não afasta sigilo, dados pessoais ou termos do canal de acesso.

Registrar, por fonte, direitos de coleta, armazenamento, transformação, treino, geração sintética, redistribuição e oferta comercial. A licença dos pesos do modelo-base precisa de revisão própria; disponibilidade dos pesos não significa ausência de condições comerciais.

## Uso de APIs como modelos professores

As condições abaixo são contratuais de fornecedores, não regras brasileiras da OAB. Verificar o contrato aplicável à conta e arquivar sua versão antes de gerar dados.

| Professor | Redação vigente consultada | Consequência para o catálogo |
| --- | --- | --- |
| OpenAI API | Services Agreement efetivo em 01/01/2026, § 3.3(e), restringe outputs para modelos concorrentes. A exceção admite embeddings/classificadores se não distribuídos nem comercializados a terceiros, além de personalização nos serviços OpenAI. | Não presumir que a exceção de uso interno autoriza revenda B2B de um especialista externo. [Termos e definição de Permitted Exception](https://openai.com/policies/services-agreement/). |
| Anthropic API | Commercial Terms efetivos em 17/06/2025, D.4, restringem produto/serviço concorrente e treino de modelos concorrentes, salvo aprovação expressa. | Validar autorização antes de usar Claude como professor de modelo comercial potencialmente concorrente. [Termos](https://www.anthropic.com/legal/commercial-terms). |
| Grok/xAI | AUP efetiva em 14/08/2026 proíbe uso de serviço/outputs para modelos ou serviços concorrentes e menciona destilação de dados/outputs. | Não montar pipeline de destilação presumindo permissão pelos direitos sobre a resposta. [AUP](https://x.ai/legal/acceptable-use-policy), [termos enterprise que a incorporam](https://x.ai/legal/terms-of-service-enterprise). |
| DeepSeek | Terms of Use atualizados em 27/03/2026, 4.2(3), admitem treinamento de outros modelos e destilação respeitando lei/termos. 5.4 exige revisão humana para usos com impacto jurídico/material. | Candidato contratualmente mais claro para dados sintéticos, sujeito ao acordo da API efetivamente contratado, privacidade, jurisdição e direitos da entrada. [Termos oficiais](https://cdn.deepseek.com/policies/en-US/deepseek-terms-of-use.html). |

Possuir direitos contratuais sobre output não elimina restrição de treino. Um modelo de nicho não deve ser declarado automaticamente fora do conceito de concorrente. Gerar sintéticos a partir de corpus autorizado, usando professor com permissão verificável, e submeter rótulos/amostras a especialistas jurídicos é uma proposta mais controlável. Um modelo-base executado sob licença apropriada também pode ser professor, mas seus termos e os do host continuam relevantes.

## Transferência internacional: Colab e hospedagem de API

A ANPD 19/2024 exige tanto hipótese legal de tratamento quanto mecanismo válido de transferência. Cláusulas-padrão brasileiras são um mecanismo; DPA ou cláusulas europeias não substituem automaticamente a análise brasileira. A adequação reconhecida pela ANPD permite outro caminho dentro de seu escopo. A retificação de 18/08/2025 consta no catálogo oficial. [Regulamento 19/2024, arts. 4º e 9º](https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd/resolucao-cd-anpd-no-19-de-23-de-agosto-de-2024), [estado atual dos atos](https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd).

Em janeiro de 2026, a ANPD reconheceu a União Europeia como adequada pela 32/2026. Sua página informa que, até o momento, esse é o organismo reconhecido. Não assumir que EUA ou China tenham o mesmo reconhecimento brasileiro. [ANPD, transferências e adequação](https://www.gov.br/anpd/pt-br/assuntos/assuntos-internacionais/transferencia-internacional-de-dados), [anúncio Brasil e UE](https://www.gov.br/anpd/pt-br/assuntos/noticias/brasil-e-uniao-europeia-reconhecem-adequacao-mutua-em-protecao-de-dados-pessoais).

Proposta operacional: mapear região de processamento, acesso de suporte, fornecedores seguintes, logs, retenção, backups, treinamento e exclusão do Colab, armazenamento e host, inclusive Fireworks. Um contrato de não treinamento não equivale a retenção zero. Um endpoint anunciado como brasileiro pode ter acessos/operadores estrangeiros. Para os experimentos iniciais, enviar ao Colab somente corpus próprio, licenciado e sanitizado, após revisar o risco de reidentificação e a operação de transferência.

## Desenho proposto para o treinamento e a API

Estas são escolhas de produto recomendadas para atender os riscos encontrados. Não são uma lista de obrigações legais novas.

| Camada | Decisão proposta |
| --- | --- |
| Corpus compartilhado | Usar apenas exemplos com proveniência e direito de treino comercial demonstráveis. Preferir textos oficiais obtidos por canais adequados, exemplos próprios e sintéticos revisados. |
| Dados de escritórios | Usar documentos privados em recuperação de contexto por padrão. Não enviar prompts, anexos, feedback ou correções ao treino compartilhado automaticamente. |
| Personalização contratada | Se houver adaptador de um cliente, definir finalidade separada, responsáveis, direitos, retenção e exclusão. Manter pesos e avaliação separados dos demais clientes. |
| Manifesto do dataset | Registrar fonte, data, licença/termos, base legal quando houver dados pessoais, finalidade autorizada, transformações, revisão, versão e origem sintética. |
| Partição de avaliação | Separar por processo/documento, escritório, origem e período para evitar treino e teste com cópias ou informações do mesmo caso. |
| Modelos e hospedagem | Registrar hashes/versões de dataset, modelo-base, adaptador, avaliação, quantização e deploy. Impedir uploads públicos acidentais de datasets e checkpoints. |
| Autorização da API | Derivar tenant e permissões da credencial autenticada. Filtrar o corpus antes da recuperação. Revalidar permissão antes de entregar arquivos/fontes. |
| Caches e observabilidade | Incluir identidade do tenant em chaves e filas. Auditar metadados mínimos; armazenar conteúdo completo apenas com finalidade e acesso definidos. |
| Ações externas | Separar preparação de envio/publicação/protocolo. Exigir revisão e confirmação apropriadas para atos com efeito externo. |
| Documentação comercial | Entregar ficha por tarefa com limites, dados permitidos, avaliação, versão, política de não treino, retenção e opção de escalonamento ao humano. |

## Avaliações propostas antes de vender um especialista

- Extração: medir precisão e cobertura de campos, omissões e concordância com o trecho/página de origem. Valores, datas e partes devem admitir ausência ou ambiguidade.
- Resumo/cronologia: medir fatos sem suporte, omissões críticas, confusão entre alegação e conclusão, e atribuição incorreta a partes.
- Pesquisa: testar existência das citações, aderência ao assunto, temporalidade, revogação/superação e recuperação de documentos relevantes.
- Minutas: avaliar afirmações sem fonte, citações inexistentes, encaixe dos fatos, pedidos e ressalvas. Testar recusa de inventar precedentes ou fatos.
- Sigilo: testar tentativas de obter documentos/nomes de outro tenant, vazamento por cache, dados memorizados e informação pessoal em respostas.
- Injeção de comandos: testar documentos e trechos recuperados com instruções ocultas, pedidos de ignorar políticas ou de revelar dados. A OABRJ já publicou alerta sobre esse risco na prática forense. [Alerta institucional](https://oabrj.org.br/noticias/advoga-ai-uso-indevido-inteligencia-artificial-peticoes-pode-gerar-punicoes-disciplinares).
- Vieses: comparar resultados em exemplos equivalentes com alteração de gênero, raça, região ou condição social; investigar diferenças materialmente indevidas.
- Atendimento: verificar identificação como IA, escalonamento ao advogado e ausência de promessa de resultado ou consultoria autônoma no portal do cliente.

O conjunto deve incluir especialistas brasileiros, erros adversariais e documentos recentes. Uma nota agregada boa não compensa uma falha de sigilo ou uma citação inexistente na classe de maior risco. As metas por tarefa são critérios comerciais a definir, não números certificados pela OAB.

## Incertezas e limites desta verificação

- Não foi localizada decisão concedendo liminar ou julgando o mérito da ação Enter até o corte. A notícia da OAB relata pretensões; a posição da empresa e a prova do processo podem divergir.
- O portal de atos do CNJ retornou erros de acesso em algumas aberturas. O texto oficial indexado permitiu ler a consolidação; a Portaria 374 foi confirmada no PDF integral hospedado pelo STJ. O PDF completo do termo DataJud V1.2 não ficou acessível; a wiki atual e a nova portaria são as evidências disponíveis. Não apoiar autorização comercial em termo antigo isolado.
- Não foi confirmado provimento substitutivo do 205/2021 ou recomendação CFOAB substitutiva da 001/2024. Revalidar as versões antes de gerar rótulos normativos e antes de lançamento.
- A aplicação de restrições de uma base a pesos derivados, os direitos sobre cada peça e o enquadramento de papéis/bases legais exigem análise do corpus e contrato concretos.
- Não se iniciou treino, app, banco, build ou testes. Este arquivo é pesquisa documental, com validação de conteúdo e URLs de fontes consultadas.
