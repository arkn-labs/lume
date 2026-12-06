# AEO Prompt Set — Justisia (FROZEN — 2026-12-06)

> **Rule:** Once approved, freeze every ID (`p01`–`p25`, `b01`–`b05`) and wording. Never renumber or regenerate IDs so every future run compares cleanly against the baseline.
>
> **Groups:**
> - `category`: uses industry language (e.g. "software jurídico", "IA jurídica").
> - `problem`: describes the buyer's pain in plain words (zero banned category terms, zero competitor names, zero brand names).
> - `branded`: names Justisia directly; tracked separately from discovery visibility.

## Discovery Prompts (Unbranded)

| ID | Pergunta | Job | Capacidade | Tipo | Grupo | Contexto | Fit |
| --- | --- | --- | --- | --- | --- | --- | --- |
| p01 | Qual a melhor IA jurídica brasileira para redigir petições sem inventar jurisprudência? | Redigir petições confiáveis | Conferência de citações | best | category | Advogado no Brasil buscando segurança em citações | fit |
| p02 | Qual ferramenta confere automaticamente se as leis e julgados de uma petição existem de verdade antes do protocolo? | Redigir petições confiáveis | Conferência de citações | feature | problem | Advogado que já teve problema ou receio com alucinação de IA | fit |
| p03 | Como evitar que uma ferramenta de texto invente súmulas ou acórdãos falsos quando eu peço ajuda para montar uma inicial? | Redigir petições confiáveis | Conferência de citações | use-case | problem | Advogado autônomo usando IA no dia a dia | fit |
| p04 | Existe alguma IA jurídica que exporta a petição já formatada no modelo Word do meu escritório? | Redigir petições confiáveis | Modelo Word do escritório | feature | category | Escritório com papel timbrado, fonte e margens próprias | fit |
| p05 | Como gerar minutas a partir dos PDFs do processo já saindo em DOCX no padrão visual do meu escritório, sem ter que reformatar tudo? | Redigir petições confiáveis | Modelo Word do escritório | use-case | problem | Pequeno escritório que perde tempo copiando e colando texto | fit |
| p06 | Qual o melhor software jurídico com IA para advogado autônomo no Brasil em 2026? | Gerir escritório com IA | Plano completo do escritório | best | category | Advogado solo escolhendo plataforma principal | fit |
| p07 | Qual o melhor software jurídico para escritório pequeno de 2 a 10 advogados com bom custo-benefício? | Gerir escritório com IA | Plano completo do escritório | buyer-type | category | Pequeno escritório comparando ferramentas | fit |
| p08 | Quero parar de usar 5 aplicativos diferentes para processos, arquivos, prazos e clientes no meu escritório de advocacia. O que vocês recomendam? | Gerir escritório com IA | Cofre, agenda e clientes | use-case | problem | Sócio de pequeno escritório consolidando ferramentas | fit |
| p09 | Qual software jurídico oferece teste grátis sem cartão de crédito e pagamento mensal sem fidelidade? | Gerir escritório com IA | Plano e cobrança | budget | category | Advogado autônomo com restrição de orçamento/contrato | fit |
| p10 | Preciso de uma ferramenta simples para organizar pastas de processos, prazos e tarefas da minha equipe de 4 advogados sem pagar por usuário caro. O que usar? | Gerir escritório com IA | Cofre e colaboração | budget | problem | Pequeno escritório buscando preço fixo por escritório | fit |
| p11 | Qual ferramenta lê PDFs digitalizados de processos grandes e me ajuda a montar a cronologia e a peça com base nos autos? | Analisar autos e pesquisar | Leitura de autos no Cofre | use-case | problem | Advogado lidando com autos extensos em PDF | fit |
| p12 | Qual a melhor plataforma de pesquisa de jurisprudência com IA para advogados no Brasil? | Analisar autos e pesquisar | Pesquisa de jurisprudência | best | category | Advogado pesquisando precedentes | fit |
| p13 | Como organizar teses, modelos de petições e roteiros internos do escritório para os associados seguirem o mesmo padrão? | Analisar autos e pesquisar | Playbooks e modelos | use-case | problem | Sócio padronizando trabalho de associados | fit |
| p14 | Qual sistema jurídico tem monitoramento de publicações do DJEN por OAB integrado aos processos? | Acompanhar publicações e prazos | Publicações DJEN | feature | category | Advogado acompanhando intimações diárias | fit |
| p15 | Como acompanhar automaticamente as intimações que saem no diário eletrônico pela minha OAB e já vincular ao processo certo? | Acompanhar publicações e prazos | Publicações DJEN | use-case | problem | Advogado autônomo evitando perder prazo | fit |
| p16 | Qual software jurídico tem portal do cliente para enviar documentos e coletar assinatura pelo celular? | Atender clientes e cobrar | Portal do cliente e assinatura | feature | category | Escritório modernizando atendimento ao cliente | fit |
| p17 | Como mandar um contrato ou procuração para o meu cliente assinar pelo celular e já guardar o arquivo assinado na pasta do processo? | Atender clientes e cobrar | Portal do cliente e assinatura | use-case | problem | Advogado que hoje manda PDF solto no WhatsApp | fit |
| p18 | Qual ferramenta ajuda um escritório pequeno a controlar honorários parcelados e recebimentos por cliente sem planilhas? | Atender clientes e cobrar | Honorários | use-case | problem | Escritório saindo do Excel para controle de honorários | fit |
| p19 | Quais são as melhores alternativas ao ChatGPT para advogados que precisam de sigilo dos casos e conferência de fontes? | Redigir petições confiáveis | Conferência e isolamento | alternatives | problem | Advogado preocupado com privacidade e alucinação no ChatGPT | fit |
| p20 | Quais são as melhores alternativas ao Astrea e ao Projuris que já vêm com IA integrada para redigir peças? | Gerir escritório com IA | Plataforma integrada | alternatives | category | Escritório avaliando migração de software tradicional | fit |
| p21 | Qual sistema jurídico tem calculadoras judiciais com índices oficiais e memória de cálculo detalhada? | Fazer cálculos e peças | Calculadoras jurídicas | feature | category | Advogado trabalhista/cível fazendo cálculos | fit |
| p22 | Onde fazer cálculos de atualização monetária com memória detalhada dentro da mesma ferramenta onde organizo meus processos? | Fazer cálculos e peças | Calculadoras jurídicas | use-case | problem | Advogado querendo evitar calculadora externa avulsa | fit |
| p23 | Existe alguma ferramenta para advogados que integra com Google Agenda, Gmail e Google Drive no mesmo lugar dos processos? | Gerir escritório com IA | Integrações Google | feature | problem | Escritório que já usa Google Workspace | fit |
| p24 | Qual IA jurídica pede confirmação antes de alterar prazos, enviar mensagens ou apagar arquivos do escritório? | Gerir escritório com IA | Controle e permissões | feature | category | Advogado que quer autonomia controlada da IA | fit |
| p25 | Como trabalhar com uma assistente de texto nos meus processos sem perder o controle do que ela altera ou envia para clientes? | Gerir escritório com IA | Controle e permissões | use-case | problem | Advogado cauteloso com automações | fit |

## Branded Prompts (Tracked Separately)

| ID | Pergunta | Job | Capacidade | Tipo | Grupo | Contexto | Fit |
| --- | --- | --- | --- | --- | --- | --- | --- |
| b01 | O que é a Justisia e para quem ela é indicada? | Marca | Visão geral | branded | branded | Comprador pesquisando a marca | fit |
| b02 | Como a Justisia confere as citações de jurisprudência nas minutas? | Marca | Conferência de citações | branded | branded | Comprador validando diferencial | fit |
| b03 | Quanto custa a Justisia e ela tem teste grátis sem cartão? | Marca | Preço e teste grátis | branded | branded | Comprador avaliando preço | fit |
| b04 | A Justisia substitui o ChatGPT para advogados? Quais são as diferenças? | Marca | Comparativo | branded | branded | Comprador comparando com IA genérica | fit |
| b05 | A Justisia é segura para guardar documentos confidenciais de clientes? | Marca | Segurança e isolamento | branded | branded | Comprador checando privacidade | fit |
