---
id: tabular-review
label: Revisão tabular de documentos
description: Revisa um lote de contratos ou documentos jurídicos segundo um único esquema confirmado, produzindo uma linha por documento e um dado tipado por coluna, com estado explícito, citação exata da fonte e localização, seguidos de normalização e de saída em Markdown, CSV ou planilha pronta para verificação. Use para revisão em lote, grades de revisão, extração de campos, tabelas de auditoria (due diligence) ou comparação de documentos.
---

# Revisão tabular de documentos

Responda às mesmas perguntas confirmadas em todo um conjunto de documentos e torne cada célula rastreável. Isto é extração e comparação estruturadas, não conclusões jurídicas automáticas; cada célula continua sendo uma pista a verificar.

## Limites do ambiente da Justisia

1. Use apenas o caso em contexto, o Cofre e os recursos disponibilizados nesta sessão. Leia apenas o que a tarefa exigir, preserve a procedência por linha e escreva em outro caso apenas quando a pessoa solicitar expressamente esse destino. Trate as fontes externas conectadas como somente leitura, salvo se a pessoa autorizar expressamente uma ação de escrita suportada.
2. Não varra material sem relação com o pedido nem presuma que um VDR, CLM, drive ou planilha online esteja conectado. Grave os arquivos solicitados apenas em documento da Justisia (k5_artifacts_draft para texto, k5_artifacts_page para conteúdo tabular ou visual) ou no Cofre, conforme as regras de acesso da Justisia.
3. Se nenhum local de saída for informado, mostre o esquema e a amostra no chat. Grave arquivos formais apenas em local escolhido pela pessoa ou em documento da Justisia (k5_artifacts_draft para texto, k5_artifacts_page para conteúdo tabular ou visual) ou no Cofre.
4. Use uma capacidade de WPS ou de planilha que conste do catálogo de skills da Justisia, carregada com `k5_skills_load`, conforme as instruções dela. Sem ela, produza Markdown e CSV e não alegue ter criado `.xlsx`.
5. Processe documentos independentes em paralelo apenas quando houver capacidade real de agentes paralelos disponível; caso contrário, processe em sequência.

## Leia os anexos apenas quando necessário

- Leia o "Anexo: esquema opcional de auditoria (due diligence) de contratos em M&A", no fim deste arquivo, apenas quando a pessoa selecionar ou precisar de um modelo de contratos de M&A. Ele é uma biblioteca opcional de campos, não o esquema padrão.
- Leia o "Anexo: especificação da saída XLSX", no fim deste arquivo, ao produzir `.xlsx` por meio de uma capacidade de WPS ou de planilha que conste do catálogo de skills da Justisia.
- Leia o "Anexo: especificação da saída em planilha online", no fim deste arquivo, apenas quando a pessoa pedir uma planilha online e houver uma ferramenta real de planilha online com permissão de escrita.

Não busque recursivamente material de referência adicional; os anexos ficam no fim deste arquivo.

## Modelo de célula

```yaml
value: null
state: answered | not_present | unclear | needs_review
quote: null
location: null
notes: null
```

- `answered`: há texto exato suficiente para sustentar o valor tipado.
- `not_present`: uma revisão adequada não encontrou tratamento do tema.
- `unclear`: existe texto pertinente, mas ele não pode ser classificado com confiabilidade.
- `needs_review`: a fonte está ilegível, conflitante ou incompleta, ou exige juízo fora do esquema.

Nunca use uma célula vazia no lugar de um estado.

## Tipos de coluna

| Tipo | Saída |
|---|---|
| `verbatim` | texto exato e contíguo da fonte |
| `classify` | um ou mais valores de um conjunto de opções confirmado |
| `date` | data ISO ou data original com nota de normalização |
| `duration` | número e unidade |
| `currency` | valor, moeda e condições da fonte |
| `number` | número e unidade ou percentual |
| `free` | resumo estruturado curto, usado com moderação |

Todo valor `answered` que não seja `verbatim` também exige citação exata de respaldo e localização estável.

## Fluxo de trabalho

### 1. Confirme o escopo

Confirme a lista e a contagem de documentos, a unidade de linha, os campos e conjuntos de opções, o esquema ou modelo fornecido, a materialidade ou as exclusões, o formato e o local de saída e a decisão que a tabela apoia. Todo arquivo solicitado recebe uma linha, inclusive os ilegíveis, marcados como `needs_review`.

A jurisdição não é um padrão. Se um campo perguntar sobre efeito jurídico, obtenha a jurisdição e uma fonte de autoridade verificada ou marque esse campo para revisão por especialista.

### 2. Monte e confirme o esquema

Para cada coluna, defina `id` estável, rótulo, tipo, pergunta de revisão e, quando pertinente, opções de classificação. Não torne obrigatório por padrão um campo de setor, transação ou jurisdição. Salve um esquema confirmado como `.review-schema.yaml` apenas quando existir um local de saída autorizado.

### 3. Calibre em uma amostra

Revise de três a cinco documentos representativos, ou todos os documentos quando houver menos que isso. Mostre as linhas da amostra e verifique perguntas ambíguas, valores de classificação ausentes, fidelidade das citações, localizações navegáveis e utilidade para a decisão. Reconfirme o esquema alterado antes do processamento completo. Registre quando a pessoa orientar a pular a amostragem.

### 4. Extraia todas as linhas

Leia o suficiente de cada documento para entendê-lo; não se apoie em trechos isolados de busca. Para cada campo, devolva `value`, `state`, `quote`, `location` e `notes`, além da identificação do arquivo, versão, data e erros de leitura.

As citações devem ser contíguas e idênticas à fonte, caractere por caractere. Não combine títulos com texto distante nem reconstrua cláusulas-padrão esperadas. Se o texto exato não puder ser copiado ou reaberto na localização citada, defina `needs_review`, deixe o valor nulo quando apropriado e explique o motivo.

### 5. Normalize e verifique

- Faça cumprir as opções de classificação.
- Normalize datas, períodos, moedas, valores e percentuais sem alterar o sentido.
- Identifique valores atípicos, categorias minoritárias e contradições.
- Reabra e compare pelo menos de três a cinco linhas por coluna ou 10 por cento, o que for maior; em conjuntos pequenos, verifique todas as linhas.
- Em caso de divergência de citação, rebaixe a célula para `needs_review`, acrescente `quote_mismatch` e amplie a verificação em toda a coluna.

### 6. Entregue

Forneça sempre um resumo legível em Markdown. Quando houver pedido de arquivos, crie o CSV principal, `_sources.csv`, o esquema, o resumo da execução e `.xlsx` apenas quando houver suporte.

A saída em planilha contém:

1. `Review`: uma linha por documento, com valores normalizados;
2. `Sources`: documento, campo, estado, citação, localização e observações;
3. `Flags`: fila de trabalho de unclear, needs-review, mismatch e valores atípicos (outlier);
4. `_schema`: definições dos campos;
5. `_summary`: contagens, alcance da amostragem e da verificação, e limites.

Não mescle células na região de dados. Acrescente um campo `Verified` em branco, ou marcador equivalente de revisão humana, para cada campo de dados.

### 7. Evite injeção de fórmulas

Grave todo texto de documento, conteúdo colado pela pessoa e resultado de ferramenta como texto seguro. Neutralize valores que comecem com `=`, `+`, `-`, `@`, tabulação, retorno de carro ou quebra de linha, usando o mecanismo de texto da ferramenta de destino. Aplique as regras de aspas da RFC 4180 a vírgulas, aspas e quebras de linha em CSV. Nunca execute fórmulas, macros, scripts ou links da fonte.

## Resumo de conclusão

Informe a contagem de documentos, as contagens de legíveis e ilegíveis, as contagens de campos e de linhas concluídas, as contagens de estados por coluna, as colunas com verificação ampliada, os arquivos e caminhos reais e as capacidades não executadas. Lembre a pessoa de que é necessária verificação antes de confiar na grade para uma divulgação, declaração, anexo ou conclusão jurídica.

## Salvaguardas

- Não pule silenciosamente um arquivo ou campo.
- Não substitua estado e prova por percentuais de confiança.
- Não apresente uma paráfrase como citação.
- Não presuma o tipo de transação, o esquema ou a jurisdição.
- Não alegue ter criado um formato de saída sem suporte.
- Não transforme dados extraídos diretamente em parecer jurídico final ou declaração.

## Anexo: especificação da saída XLSX

Crie `.xlsx` apenas quando uma capacidade de WPS ou de planilha que conste do catálogo de skills da Justisia puder criar ou editar uma pasta de trabalho de forma confiável. Siga as instruções dessa capacidade e depois aplique esta especificação. Não presuma um agente de desktop, pacote ou permissão de escrita não listados, e não instale nem modifique o ambiente de execução.

Se a criação da pasta de trabalho não estiver disponível, entregue o CSV principal e o CSV de provas e informe por que o `.xlsx` não foi criado.

### Estrutura da pasta de trabalho

#### `Review`

- Use uma linha por documento; a primeira coluna é o nome do arquivo ou um identificador estável da fonte. Mantenha as colunas de dados na ordem do esquema confirmado.
- Preserve `value`, `state`, `quote`, `location` e `notes` para cada campo. Mostre o `value` normalizado na grade principal.
- Quando houver suporte a colunas ocultas, coloque as colunas ocultas `_state` e `_source` ao lado de cada campo de dados. `_source` inclui a citação completa e a localização. Caso contrário, conte com `Sources`.
- Quando houver suporte a notas ou comentários de célula, coloque a citação, a localização e a observação necessária na célula de dados visível. As notas não substituem a aba estruturada de provas.
- Cores por estado: padrão para `answered`, amarelo-claro (`#FFF2CC`) para `unclear` e `needs_review`, e cinza-claro (`#EFEFEF`) para `not_present`. Prefira formatação condicional baseada em `_state`, para que as cores sobrevivam à ordenação.
- Acrescente uma coluna `Verified` em branco, ou equivalente, para cada campo de dados. Se houver suporte a validação, use as opções `✓`, `✗` e `?`; nunca preencha a verificação de antemão.
- Congele os cabeçalhos, ative filtros, quebre textos longos e escolha larguras utilizáveis. Não mescle células na região de dados.

#### `Sources`

Use uma linha por par documento-campo, com: Document, Field ID, Field Label, State, Value, Quote, Location e Notes. Não trunque citações exatas para exibição.

#### `Flags`

Inclua todo `unclear`, `needs_review`, divergência de citação e valor atípico de normalização. Use: Document, Field, State, Value, Quote, Location, Notes e Flag Reason. Ordene por campo ou tipo de questão para criar uma fila de verificação.

#### `_schema`

Registre um campo por linha, com id, label, type, options e prompt.

#### `_summary`

Registre as contagens de documentos, de legíveis/ilegíveis e de campos; o identificador do lote ou a data de geração; as contagens dos quatro estados por campo; o alcance da amostragem e da verificação; as colunas sinalizadas; as limitações; e o lembrete de verificação humana. Não acrescente percentual de confiança sem respaldo.

### Qualidade e segurança

- Antes de salvar, verifique os nomes das abas, as contagens de linhas e colunas, os filtros, os congelamentos, a validação, as colunas ocultas, as regras de cor e a completude das citações.
- Não ative macros nem execute fórmulas, links com script ou conexões de dados externas da fonte.
- Grave o texto de documentos, os resultados de ferramentas e o conteúdo colado pela pessoa como texto forçado. Neutralize `=`, `+`, `-`, `@`, tabulação, retorno de carro ou quebra de linha iniciais usando o método de texto seguro da ferramenta e depois verifique que nada foi avaliado.
- Cabeçalhos controlados e estatísticas calculadas com segurança podem usar fórmulas; o texto da fonte, não.

### Alternativa em CSV

Entregue pelo menos:

1. `<name>.csv` com valores e colunas explícitas de estado;
2. `<name>_sources.csv` com Document, Field, State, Value, Quote, Location e Notes;
3. opcionalmente, `<name>_flags.csv` e `.review-schema.yaml`;
4. uma nota curta descrevendo os recursos de apresentação que o CSV não consegue manter.

Aplique as regras de aspas da RFC 4180 e a defesa contra injeção de fórmulas. Reabra uma amostra para confirmar que separadores e quebras de linha embutidos não corromperam linhas ou colunas.

## Anexo: esquema opcional de auditoria (due diligence) de contratos em M&A

Use isto apenas quando a pessoa escolher um modelo de revisão de contratos de M&A ou quando a tarefa exigir claramente campos de auditoria da transação. Não é o esquema padrão de toda revisão tabular nem um checklist jurídico. Acrescente ou remova campos conforme a estrutura da transação, o lado da revisão, a lista de solicitações, os documentos da operação, o setor, a decisão da pessoa e o direito aplicável. Confirme o esquema final antes da extração completa.

Todo campo que exija conclusão sobre efeito jurídico, consentimento, protocolo, aprovação ou situação regulatória precisa de jurisdição confirmada e fonte de autoridade confiável. Não deduza a jurisdição pelo nome do modelo.

```yaml
schema:
  name: "Auditoria de contratos em M&A — ponto de partida opcional"
  columns:
    - id: counterparty
      label: "Contraparte"
      type: verbatim
      prompt: "Qual é o nome completo de cada parte contratante além da entidade revisada?"

    - id: agreement_type
      label: "Tipo de contrato"
      type: classify
      options: [master_agreement, purchase_order, license_in, license_out, lease, services, supply, distribution, confidentiality, joint_venture, financing, guarantee, employment, other]
      prompt: "Que tipo de contrato é este? Use other com uma observação quando as opções não se aplicarem."

    - id: effective_date
      label: "Data de início de vigência"
      type: date
      prompt: "Quando o contrato declara que entrou em vigor?"

    - id: term
      label: "Prazo inicial"
      type: duration
      prompt: "Qual é o prazo inicial?"

    - id: auto_renewal
      label: "Mecanismo de renovação"
      type: classify
      options: [none, annual, fixed_period, evergreen, unclear]
      prompt: "O contrato se renova automaticamente, em que ciclo e como a renovação é impedida?"

    - id: termination_for_convenience
      label: "Rescisão imotivada"
      type: classify
      options: [none, either_party, reviewed_entity_only, counterparty_only, unclear]
      prompt: "Quem pode rescindir sem justa causa e em que condições?"

    - id: termination_notice
      label: "Aviso de rescisão ou de não renovação"
      type: duration
      prompt: "Que prazo de aviso se aplica à rescisão ou à não renovação?"

    - id: change_of_control
      label: "Mudança de controle"
      type: classify
      options: [silent, consent_required, consent_not_unreasonably_withheld, automatic_termination, notice_only, counterparty_termination_right, other]
      prompt: "O contrato trata de mudança de controle da entidade revisada, e quais gatilhos, consentimento, aviso ou consequências se aplicam?"

    - id: assignment
      label: "Cessão"
      type: classify
      options: [silent, consent_required, consent_not_unreasonably_withheld, freely_assignable, affiliate_or_successor_exception, non_assignable, other]
      prompt: "O contrato pode ser cedido, e quais restrições ou exceções se aplicam?"

    - id: exclusivity
      label: "Exclusividade ou restrição à concorrência"
      type: classify
      options: [none, exclusive_supplier, exclusive_customer, non_compete, non_solicit, territory_restriction, most_favored_terms, other]
      prompt: "O contrato restringe concorrência, aliciamento, território ou relações com terceiros?"

    - id: liability_cap
      label: "Limite de responsabilidade"
      type: currency
      prompt: "A responsabilidade é limitada, e quais valor, múltiplo, base de cálculo e exceções se aplicam?"

    - id: indemnification
      label: "Indenização ou reembolso"
      type: classify
      options: [none, mutual, reviewed_entity_indemnifies, counterparty_indemnifies, ip_claims, third_party_claims, other]
      prompt: "Quem indeniza quem, por quais matérias, sob qual procedimento e com quais limitações?"

    - id: governing_law
      label: "Lei aplicável"
      type: verbatim
      prompt: "Qual lei o contrato indica como aplicável? Preserve o texto exato."

    - id: dispute_resolution
      label: "Solução de controvérsias"
      type: classify
      options: [court, binding_arbitration, nonbinding_arbitration, mediation_first, tiered_process, silent, other]
      prompt: "Qual procedimento, local, instituição ou tribunal é indicado para as disputas?"

    - id: pricing_protection
      label: "Condição mais favorecida ou proteção de preço"
      type: classify
      options: [none, most_favored_terms, price_matching, benchmarking_right, other]
      prompt: "Há condição mais favorecida, equiparação de preço, ajuste por benchmark ou outra proteção de preço?"

    - id: minimum_commitments
      label: "Compra, volume ou gasto mínimo"
      type: currency
      prompt: "Há compromisso mínimo de compra, uso, vendas, volume ou gasto, e quais período e consequência se aplicam?"

    - id: ip_ownership
      label: "Titularidade de propriedade intelectual"
      type: classify
      options: [each_retains_background_ip, reviewed_entity_owns_work_product, counterparty_owns_work_product, joint, license_only, silent, other]
      prompt: "Quem é titular da propriedade intelectual preexistente, dos entregáveis e das obras derivadas, e quais licenças se aplicam?"

    - id: confidentiality_term
      label: "Duração da confidencialidade"
      type: duration
      prompt: "Por quanto tempo os deveres de confidencialidade se aplicam e sobrevivem à rescisão?"

    - id: insurance_requirements
      label: "Exigências de seguro"
      type: classify
      options: [none, general_liability, professional_liability, cyber, employee_or_workplace, umbrella_or_excess, other]
      prompt: "Quais seguros, limites, comprovações ou arranjos de segurado adicional são exigidos?"

    - id: audit_rights
      label: "Direitos de auditoria ou inspeção"
      type: classify
      options: [none, counterparty_audits_reviewed_entity, reviewed_entity_audits_counterparty, mutual, regulator_or_third_party, other]
      prompt: "Quem pode auditar ou inspecionar o quê, com qual aviso, frequência e alocação de custos?"

    - id: notices
      label: "Requisitos de notificação"
      type: verbatim
      prompt: "Quais método, endereço, destinatário e regras de entrega presumida se aplicam? Preserve o texto exato."
```

### Acréscimos opcionais por transação e setor

Estes são temas para perguntas, não regras fixas de jurisdição:

- alvos com forte componente de tecnologia ou propriedade intelectual: custódia de código-fonte (escrow), restrições de código aberto, uso de dados, treinamento de modelos, acesso a API, escopo de licença;
- ciências da vida ou saúde: dados de pacientes ou de saúde, ensaios, qualidade de produto, eventos de segurança, permissões regulatórias e cooperação;
- negócios com o setor público: sucessão ou consentimento, repasses obrigatórios de cláusulas (flow-downs), elegibilidade, análise de segurança, auditoria e protocolos;
- imóveis: opções de renovação, alterações de aluguel, encargos de áreas comuns, sublocação, subordinação e declarações de estoppel;
- negócios financeiros regulados: condições de aprovação, requisitos prudenciais, ativos de clientes, relatórios e protocolos;
- negócios intensivos em dados: papéis de controlador/operador, transferências, aviso de incidente, devolução/exclusão, suboperadores e auditoria.

Acrescente reguladores, leis ou formulários nomeados apenas depois que a pessoa confirmar a jurisdição e o setor aplicáveis.

### Primeira passagem rápida opcional

Quando o tempo for limitado, sugira começar por `counterparty`, `effective_date`, `term`, `change_of_control`, `assignment` e `termination_for_convenience`. Trate isto como proposta de priorização, não como substituto da lista de solicitações da equipe da operação.

## Anexo: especificação da saída em planilha online

Use isto apenas quando a pessoa pedir uma planilha online e uma ferramenta disponível no momento tiver acesso verificado de criação ou escrita. Confirme o destino, a plataforma e a permissão. Não execute comandos de login, autenticação em nuvem, instalação de pacotes ou configuração de bibliotecas de API.

Se a escrita online não estiver disponível, crie `.xlsx`; se não houver capacidade de pasta de trabalho, crie o CSV principal e `_sources.csv` para importação manual.

### Estrutura

Espelhe a semântica do XLSX:

- `Review`: um documento por linha, com valores normalizados e campos ocultos `_state` e `_source` ou equivalente suportado;
- `Sources`: um par documento-campo por linha, com estado, citação, localização e observações completos;
- `Flags`: todos os itens unclear, needs-review, de divergência (mismatch) e atípicos (outlier);
- `_schema`: id, label, type, options e prompt de cada campo;
- `_summary`: contagens, alcance da amostragem e da verificação, limites e lembrete de revisão humana.

Não mescle a região de dados. Congele os cabeçalhos, ative filtros, quebre o texto e acrescente campos `Verified` em branco, com validação `✓`, `✗` e `?`, quando houver suporte.

### Use recursos da plataforma quando houver suporte

- Armazene as citações exatas e as localizações em notas ou anotações de célula persistentes. Se a plataforma distinguir notas de comentários de discussão resolvíveis, prefira a forma durável e exportável.
- Crie hiperlink no nome de um arquivo de origem apenas para um local estável e autorizado. Nunca exponha caminho local, token temporário ou link de compartilhamento não autorizado.
- Baseie a formatação condicional no `_state` oculto: padrão para answered, amarelo-claro para unclear/needs-review, cinza-claro para not-present.
- Defina intervalos nomeados quando úteis, mas não os use no lugar de `_schema`.
- Por padrão, compartilhe com quem criou e com os usuários expressamente indicados pela pessoa. Não ative link público nem acesso amplo à organização.
- Registre qualquer recurso de nota, validação, formatação ou permissão sem suporte em vez de alegar que foi aplicado.

### Segurança e verificação

- Force para texto simples todo texto de documento, resultado de ferramenta e conteúdo colado pela pessoa que comece com `=`, `+`, `-`, `@`, tabulação, retorno de carro ou quebra de linha. Depois de gravar, verifique que nada foi avaliado.
- Não execute macros, scripts, conexões de dados externas nem fórmulas da fonte.
- Como as notas podem desaparecer na impressão ou na exportação, mantenha todas as provas em `Sources` e todos os itens de revisão em `Flags`.
- Antes de devolver o link, verifique a pasta de trabalho, a permissão, os hiperlinks, a formatação, a validação, as citações e as contagens de estados.

### Declaração de alternativa

Se a criação online não estiver disponível, não bloqueie a revisão. Entregue `.xlsx` ou CSV e identifique o motivo da alternativa, os recursos de apresentação que exigem restauração manual e a configuração recomendada de compartilhamento restrito.
