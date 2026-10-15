# Concorrentes e oportunidades de modelos especialistas jurídicos

Pesquisa em 12/10/2026. Fontes externas primárias: páginas comerciais, manuais, documentação de API e termos publicados pelas próprias empresas. A comparação do Lume usa o [manual revisado em 02/10/2026](../manual-lume.md). Não houve acesso às contas dos concorrentes nem execução do Lume. Capacidades descritas são documentadas, não resultados de uma avaliação independente. Oportunidades comerciais abaixo são hipóteses, não interesse declarado em comprar.

## Conclusão para o catálogo

Os concorrentes já oferecem pesquisa, redação e análise com IA. Uma API de “advogado especialista” teria sobreposição com produtos existentes. A oportunidade mais concreta é vender tarefas delimitadas que possam ser avaliadas e integradas separadamente: extração com fonte, classificação com abstenção, organização de autos, parâmetros de cálculo, pertinência de jurisprudência e revisão de afirmações contra documentos.

O Lume já contém fluxos onde essas tarefas podem ser testadas. Isso permite desenvolver o produto interno primeiro e oferecer a mesma tarefa por API quando houver dados licenciados, avaliação humana e custo total comprovado. Ser menor não demonstra sozinho qualidade, economia nem demanda.

## O que o Lume documenta hoje

Segundo o [manual](../manual-lume.md), o Lume tem:

- Cofre e Biblioteca, processamento de PDF com OCR, DOCX, EML, XLSX, CSV e TXT, com referências a páginas, parágrafos, mensagens ou células; busca semântica e alternativa textual quando necessário.
- Separação de anexos de petições a partir de PDFs digitalizados, com plano de intervalos e ordem revisados pela pessoa.
- Perfis de pesquisa por caso com questão, objetivo, tese, fatos documentados, alegações e lacunas; avaliação de pertinência e referências versionadas a julgados.
- Cronologias, minutas, editor, versões e exportação PDF/DOCX; revisão automática de citações e checklist humano por versão.
- Clientes, tarefas, reuniões, associados, portal do cliente, honorários, propostas e contratos; cobranças via Asaas quando conectado.
- Cálculos jurídicos beta: correção, rescisão assistida, Price/SAC, pensão, aluguel, restituição ao consumidor e débitos/créditos federais. As premissas são do advogado; séries incompletas impedem o cálculo.
- Fontes judiciais habilitadas, vínculos, publicações e alertas, condicionados à fonte e aos coletores. Não há cálculo automático de prazo processual.
- E-mail e agenda Google, Drive/Docs, Mensagens e WhatsApp Business habilitado, com permissões e confirmações para atos críticos.
- Agente com ferramentas que respeitam acesso ao recurso, versão e confirmação. O manual exige distinguir fonte, inferência e lacuna e não afirmar sucesso sem retorno da ferramenta.

Essas capacidades não equivalem a prontidão comercial nacional. O manual descreve restrições de fonte, integração e configuração e não garante cobertura completa, validade de intimação, correção jurídica de uma minuta nem probabilidade de vitória.

## Paralelo das plataformas

| Área | Lume documentado | Projuris | Jusfy | Jusbrasil |
| --- | --- | --- | --- | --- |
| Gestão | Casos, clientes, agenda, tarefas, honorários e portal | ADV oferece clientes, processos, ERP financeiro, workflow e área do cliente [P1] | Gestão de clientes, prazos, documentos e cobranças [J1] | Soluções empresariais para consulta e monitoramento de carteira [B2] |
| Processos/publicações | Fontes e coletores condicionados; sem prazo automático | Captura, intimações e calculadora de prazos [P1] | JusTracker, andamentos e prazos vinculados [J2] | API processual, monitoramento e diários [B2] |
| Classificação | Oportunidade nos documentos/publicações existentes | Classificador de andamentos com “Outros” [P2] | Organização em mapa do caso [J2] | Classificação de andamentos anunciada nas APIs [B2] |
| Documentos e OCR | Processamento multiformato; fontes; versões | Documentos e modelos [P1], resumo de inicial [P3] | Drive, modelos e leitura de documentos [J1/J3] | Anexos contextualizam Jus IA [B1]; autos por peça na API [B2] |
| Pesquisa | Web, julgados, pertinência, referências | Consulta a bases externas anunciada [P1] | Pesquisa por tema/documento integrada à IA [J4] | Jurisprudência, teses e corpus próprio [B1] |
| Redação | Minutas, contratos, cronologias, editor e exportação | Peças, resumos e templates [P1] | Peças, contratos, revisão e resumos [J3] | Peças, contratos, e-mails e resumos [B1] |
| Revisão/evidência | Revisão de citações e decisão humana por versão | Resumos e feedback registrado [P3] | Manual exige revisão profissional [J3] | Links para fontes e revisão pelo usuário [B1/B3] |
| Cálculos | Beta; premissas explícitas; séries BCB | Financeiro e calculadora de prazos [P1] | Calculadoras; IA extrai parâmetros, motor calcula [J5] | Não verificado nesta pesquisa |
| Comunicação | Google, Mensagens, portal e WhatsApp piloto | WhatsApp, histórico e comunicação com clientes [P1] | IA no WhatsApp, e-mail e links de cobrança [J1] | Jus IA redige e-mails; envio integrado não verificado [B1] |
| API/parcerias | Catálogo B2B ainda é proposta | API e canal de fornecedor white label [P4/P5] | API pública geral não localizada | API B2B processual; exclui jurisprudência e Jus IA [B2] |

“Não verificado” ou “não localizado” significa limite desta pesquisa, não inexistência de um recurso.

### Evidências Projuris

**P1.** A página ADV descreve gestão, financeiro, documentos, IA, integrações e as diferenças entre Start e ADV completo. Há algumas inconsistências na própria página sobre financeiro no Start. Esta análise não usa o Start para afirmar equivalência a ERP completo. [Página oficial ADV](https://www.projuris.com.br/adv/).

**P2.** O manual do classificador lista categorias processuais e informa atribuição automática quando uma categoria passa de 65%; caso contrário, retorna “Outros”. É um limiar declarado pelo fornecedor, não evidência de calibração ou de precisão jurídica de 65%. [Manual do classificador](https://projurishelp.atlassian.net/wiki/spaces/BDC/pages/1114630/Classificador%2Bde%2BAndamentos%2Bcom%2BProjuris%2BIA).

**P3.** No Projuris Empresas, o resumo de inicial extrai partes, ação, fatos, argumentos, provas e pedidos do PDF, salva a síntese e permite feedback. A página informa limite de 100 mil caracteres. [Resumo de inicial](https://www.projuris.com.br/blog/resumo-inicial-novidade/). Outra função resume o histórico de requisições internas, com revisão humana das questões jurídicas. [Resumo de requisições](https://www.projuris.com.br/blog/resumo-requisicoes-novidade/).

**P4.** A ajuda da API ADV declara consulta, criação e atualização de dados por sistemas externos. Isso demonstra integração de gestão, não uma licença automática para treinamento em dados dos clientes. [Integrações API](https://projurishelp.atlassian.net/wiki/spaces/BDC/pages/1114969/Integra%2Bes%2BAPI%2B-%2BProjuris%2BADV).

**P5.** O programa de parcerias publica caminhos de marketplace e fornecedor white label, apoio por API/webhook/SSO, homologação e avaliação de aderência. Existe um canal documentado para integrar fornecedores. A publicação não prova intenção de contratar este projeto. [Parcerias](https://www.projuris.com.br/parcerias/).

**P6.** A Central de Confiança do Projuris Empresas declara não treinar com dados de clientes, usar OpenAI/Google/Anthropic via OpenRouter e impedir outros provedores. Declara ZDR no provedor e histórico interno por até 60 dias. Isso é política publicada, não auditoria nossa. Uma proposta com Fireworks ou provedor próprio exigiria homologação e eventual revisão dessa lista. Não extrapolar essa política automaticamente a todos os produtos da empresa. [Central de Confiança](https://projurishelp.atlassian.net/wiki/spaces/PE/pages/739246104/Central%2Bde%2BConfian%2Ba%2BProjuris%2BIA).

### Evidências Jusfy

**J1.** A visão geral reúne IA, pesquisa, calculadoras, modelos, Drive, gestão, assinaturas, sites, e-mail e pagamentos. A IA está disponível também por WhatsApp; Jusfy Pay gera links Pix/boleto/cartão. [Ferramentas e soluções](https://help.jusfy.com.br/conhe%C3%A7a-as-ferramentas-e-solu%C3%A7%C3%B5es-da-jusfy).

**J2.** O manual Processos descreve JusTracker, consulta por OAB/CNJ, monitoramento, publicações, mapa do caso e prazos criados pelo usuário a partir de andamentos. Declara limitações em segredo de justiça. Algumas passagens anunciam disponibilidade ilimitada e outras falam em limites; isso impede presumir volume contratado sem proposta específica. [Manual Processos](https://help.jusfy.com.br/manual-de-uso-jusprocessos).

**J3.** A ajuda documenta geração/revisão de documentos, resumo, análise, argumentos e jurisprudência. Recomenda revisão antes do protocolo ou envio e mantém a responsabilidade do advogado. [Manual IA](https://help.jusfy.com.br/manual-de-uso-da-jusgpt).

**J4.** O manual de jurisprudência permite pesquisa por tema ou documento e integração à conversa com IA. Recomenda avaliar contexto, pertinência e atualidade antes de aplicar a decisão. [Manual Jurisprudência](https://help.jusfy.com.br/manual-de-uso-jurisprud%C3%AAncia).

**J5.** JusCalc Fácil usa IA para sugerir índices, juros, períodos e plano editável. O cálculo final pertence ao motor determinístico. Esse desenho confirma a utilidade de um modelo de extração separado do cálculo. [Manual JusCalc Fácil](https://help.jusfy.com.br/manual-de-uso-juscalc-f%C3%A1cil-da-jusfy).

**J6.** Jusfy Empresas anuncia IA adaptada ao padrão/histórico da equipe. A página não permite determinar se “treinar” significa atualização de pesos, recuperação de documentos ou instruções. Não inferir arquitetura nem direito de reutilização de documentos a partir da palavra comercial. [Jusfy Empresas](https://jusfy.com.br/empresas/).

**J7.** O resumo oficial dos termos informa que ativos da plataforma não podem ser usados sem autorização. A íntegra atual é vinculada ao aplicativo. Não presumir que uma assinatura autorize extração em massa de modelos, bases ou saídas para treinar um concorrente. [Termos na ajuda](https://help.jusfy.com.br/termos-de-uso-da-jusfy).

### Evidências Jusbrasil

**B1.** Jus IA combina pesquisa de jurisprudência/teses, documentos anexados e criação/revisão de peças, contratos e resumos. Fornece links para fontes no Jusbrasil. A página declara que dados pessoais inseridos não aperfeiçoam respostas para outros usuários. Isso não comprova isoladamente ausência de toda retenção por todos os suboperadores. [Jus IA](https://ia.jusbrasil.com.br/).

**B2.** Jusbrasil Soluções anuncia APIs de processos, monitoramento, diários e autos individualizados para análise com IA, além de dados empresariais. Sua FAQ é expressa: a API não fornece jurisprudência nem Jus IA. A página menciona data lake para modelos e produtos, mas as permissões concretas devem constar do contrato; consulta, treino e redistribuição são operações diferentes. [APIs Jusbrasil Soluções](https://conteudo.jusbrasil.com.br/api). Há documentação técnica pública de integração. [Documentação](https://api.jusbrasil.com.br/docs/index.html).

**B3.** Os termos tratam robôs e APIs não autorizadas como acessos ilegítimos, descrevem a plataforma como localizadora/indexadora de conteúdo oficial e reservam direitos sobre a plataforma e seus conteúdos. A existência de uma decisão pública também no Jusbrasil não licencia sua coleção, formatação, conteúdos autorais ou produto de IA. [Termos oficiais](https://suporte.jusbrasil.com.br/hc/pt-br/articles/360041534072-Termos-de-Uso-da-Plataforma-Jusbrasil).

## Tarefas compartilhadas que poderiam virar produtos

As propostas seguintes são inferências a partir dos fluxos documentados. Cada comprador pode já resolver a tarefa internamente. O catálogo deve demonstrar melhoria com os dados e critérios do comprador.

| Tarefa/API proposta | Uso imediato no Lume | Onde um concorrente poderia usar | Dados e avaliação necessários | Limite essencial |
| --- | --- | --- | --- | --- |
| Extração de documento jurídico | Cofre, cliente, perfil do caso e cálculo | Entrada de iniciais, autos e cadastro em todas as plataformas | Documentos autorizados e rótulos de campos, com página/trecho; medir exatidão por campo e omissão | Não inventar valores; distinguir alegação de fato documentado |
| Segmentação de autos/anexos | Planejamento de anexos com intervalos | Autos por peça no Jusbrasil; Drive Jusfy; documentos Projuris | Limites de páginas anotados, classes e títulos; avaliar erro de fronteira e peça perdida | Preservar original e revisão antes do protocolo |
| Classificação de publicação/andamento | Priorização de alertas judiciais | Classificador Projuris, Processos Jusfy, monitoramento Jusbrasil | Rótulos por tipo, tribunal e formato; matriz de confusão e falso negativo crítico | Abster-se; não determinar sozinho começo/fim de prazo |
| Extração de parâmetros de cálculo | Preparar formulários do módulo beta | JusCalc; outros motores de cálculo licenciados | Sentenças/contratos anotados com índices, datas, taxas e fonte; acerto exato por campo | O modelo não calcula nem decide índice aplicável sem validação |
| Embeddings/reranking jurídico | Busca do Cofre e seleção de julgados | Pesquisa por documento Jusfy; busca Jusbrasil; conhecimento interno Projuris | Pares consulta/documento pertinentes e negativos difíceis; Recall@k e nDCG com conjuntos por processo/tempo | O comprador fornece corpus autorizado; embedding não concede acesso |
| Pertinência e relação com tese | Avaliação do perfil versus versão do julgado | Pesquisa e assistentes de todas as plataformas | Pares caso/julgado rotulados por juristas; fundamento favorável, contrário, distinguível ou insuficiente | Similaridade textual não prova pertinência nem chance de êxito |
| Afirmação versus fonte | Revisão de citações e checklist por versão | Revisão de peças/resumos em todas as plataformas | Afirmação e trecho com rótulos sustentado/contrário/insuficiente; medir omissões e falso “sustentado” | Exibir trecho; conferir identificadores de forma determinística |
| Resumo e cronologia com evidência | Cronologias e minutas documentais | Resumo de inicial/requisições Projuris; documentos Jusfy/Jus IA | Eventos e resumos humanos com fontes; cobertura e contradições, não apenas estilo | Datas incertas e lacunas ficam explícitas |
| Redação delimitada | Primeiro rascunho de seção ou cláusula | Templates Projuris/Jusfy e documentos Jus IA | Exemplos licenciados com contexto, fontes e revisão; avaliar alteração de fatos, citações e trabalho de revisão | Estratégia ampla e casos atípicos podem exigir modelo maior/jurista |
| Comunicação assistiva | Rascunhos Gmail/WhatsApp e explicação do andamento | Comunicação Projuris; WhatsApp/e-mail Jusfy; texto Jus IA | Exemplos consentidos e revisados; preservação de fatos, tom e exposição de dados | Envio é decisão do aplicativo/pessoa, não dos pesos |
| Roteamento para ferramentas | Escolher módulo e preencher proposta do agente | Assistentes e integrações dos concorrentes | Pedidos anotados, ambiguidades e resultados; medir chamada correta e solicitação de esclarecimento | Sessão, escritório, acesso, idempotência e confirmação ficam no servidor |
| Ocultação de identificadores | Preparar conjuntos de avaliação/treino | Fluxos de dados e documentos de todos | Rótulos de identificadores, indiretos e casos adversariais; avaliar vazamento e perda de utilidade | Mascaramento automático não comprova anonimização |

Uma única família de modelos pode atender várias tarefas. Não há necessidade de manter um modelo distinto para cada tela. Extração e classificação podem compartilhar base/adaptador quando a avaliação justificar; busca e reranking têm objetivos diferentes da geração de minutas.

## Prioridade proposta para o Lume e vendas futuras

1. **Extração e parâmetros de cálculo.** Saídas pequenas, campos verificáveis e integração já existente. O trabalho de revisão é mensurável. JusCalc já demonstra o padrão IA mais motor determinístico.
2. **Segmentação, classificação e evidência.** Há aplicações de volume em autos e monitoramento. O valor comercial precisa considerar custo da revisão e do erro, não apenas tokens economizados.
3. **Busca e pertinência.** O Lume tem perfil e versões de material; um produto de recuperação pode operar sobre o corpus de cada comprador. Exige avaliação de recuperação, comparação com busca híbrida e licença clara.
4. **Resumo/cronologia e revisão de citações.** Podem usar evidência dos produtos anteriores e funcionar como módulos. Não vender detector universal de erro jurídico ou garantia de ausência de alucinação.
5. **Redação especializada.** Começar por seções e contratos padronizados de áreas específicas, sem assumir que cobrir todo o direito brasileiro é consequência de um fine-tuning.

Para Projuris, uma oferta via integração ou white label tem canal publicado, mas precisa passar pela política de fornecedores. Para Jusfy, encaixes fortes são parâmetros de cálculo, pesquisa por documento e processos, com descoberta técnica sobre integração. Para Jusbrasil, o encaixe hipotético é processamento sobre seus dados e produto existente; não há motivo para pressupor que queira substituir sua IA por um fornecedor menor.

## Corpus e direitos de uso

O conjunto de treinamento deve registrar origem, licença/base contratual, finalidade permitida, possibilidade de uso comercial, retenção, transformação e redistribuição. A documentação de API de gestão demonstra transporte de dados, não autorização de treinamento.

- Documentos privados usados no Lume devem ficar no contexto do escritório por padrão. Participar do produto ou receber uma resposta não implica conceder material para treinar uma suíte revendida a outros negócios.
- Modelos/petições autorais, doutrina, coleções e saídas de concorrentes precisam de autorização aplicável. As restrições dos termos [J7/B3] impedem pressupor disponibilidade pelo simples acesso.
- Para corpus público, coletar de fontes oficiais autorizadas e conservar identificador, data e versão. Conferir separadamente regras da fonte, dados pessoais, sigilo e treinamento.
- Uma contratação de autos/dados deve delimitar direito de consultar, criar embeddings, fazer fine-tuning, conservar dados derivados e servir modelos para terceiros. [B2] é evidência de oferta comercial, não a licença assinada.
- Para exemplares gerados por modelos professores, verificar os termos do fornecedor antes de usar as saídas para treinar uma oferta concorrente. Esta pesquisa de concorrentes não resolve as licenças desses modelos.
- Dados sintéticos precisam de revisão e controles de contaminação. Texto sintético não demonstra jurisprudência verdadeira, ausência de dados memorizados nem permissão herdada de um documento de origem.

## O que ainda requer descoberta e prova

Não foi verificada disposição de compra, volume de requisições, custo de IA dos concorrentes, receita/margem, fornecedores de todos os produtos, acurácia, latência ou condições comerciais das APIs. Métricas publicitárias de produtividade e tamanho de bases não foram usadas para projetar receita.

O piloto deve comparar com o sistema atual do Lume e com modelos generalistas relevantes usando o mesmo conjunto de casos, documentos e critérios humanos. Dividir treinamento/teste por processo, cliente e período reduz vazamento entre peças do mesmo caso. Registrar custo por saída aceita, tempo de revisão, fallback e erro crítico. Economia de inferência sem essa comparação não fundamenta o catálogo.

Para entrevistas com possíveis integradores, levar uma tarefa concreta, formato de entrada/saída, amostra licenciada, métricas, preço hipotético e requisitos de retenção. Perguntar quais campos/tarefas geram retrabalho, que volume existe, qual erro interrompe o fluxo, quem fornece os rótulos, quais provedores estão aprovados e que direitos de treinamento o contrato permitiria. Essas respostas definem o produto vendável.

## Verificação realizada

Leitura do manual local e navegação em fontes oficiais. Arquivo de pesquisa criado sem mudança de aplicação. Nenhum teste, servidor, banco ou build iniciado.
