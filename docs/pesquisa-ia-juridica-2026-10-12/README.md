# Modelos jurídicos especialistas: decisão para o Lume e catálogo B2B

Pesquisa e fontes consultadas em **12/10/2026**. Visão analisada: Lume como primeiro cliente e ambiente de validação de uma empresa brasileira que fornece funções de IA jurídica a outros negócios, inclusive concorrentes do aplicativo.

## Veredito

A tese é viável como catálogo de funções assistivas delimitadas, desde que haja dados autorizados, qualidade demonstrada e integração vendável. A A100 de 80 GB permite iniciar os experimentos. Eu começaria com **extração factual e verificação de evidência**, e testaria ranking/embeddings em paralelo ao baseline. Redação jurídica fundamentada vem depois, quando houver corpus e avaliação suficientes. Esta é uma recomendação de produto, não comprovação de demanda.

Ser especialista menor não garante economia. APIs pequenas generalistas já são muito baratas, incluindo modelos fechados e open-weight hospedados. O custo fixo de GPU, a qualidade, o retrabalho, as avaliações e o tempo de revisão podem dominar a conta. O objetivo deve ser custo por tarefa útil com responsabilidade profissional preservada.

## Entregas

- [Painel interativo](painel.html): dez casos de uso, tarifas de APIs, TCO, fallback, revisão, aceitação, equilíbrio e implantação; cenários editáveis de volume.
- [Catálogo e implementação](catalogo.md): inventário com evidência no código, candidatos, datasets, métricas, integração, rollout e API B2B.
- [Concorrentes](concorrentes.md): Projuris, Jusfy e Jusbrasil, funcionalidades anunciadas, paralelo com Lume e oportunidades de fornecimento.
- [Normas e dados](normas.md): OAB, LGPD/ANPD, CNJ, DataJud, direitos de corpus e teachers; natureza e alcance de cada instrumento.
- [Preços e serving](precos-serving.md): tarifas atuais, compatibilidade Fireworks por checkpoint, limites de LoRA, Colab e termos de geração sintética.
- [Método financeiro](economia.md), [tarifas estruturadas](precos.json), [hipóteses de workload](cenarios.json): cálculo reproduzível e separação entre preço publicado e estimativa.
- [Prioridade por valor e velocidade](priorizacao.md), com [hipóteses do gráfico](priorizacao.json): recorte do primeiro piloto, faixas de desenvolvimento e benefício operacional adicional a medir.

## O paralelo comercial mais importante

Os concorrentes já oferecem etapas de pesquisa, documentos, análise e gestão que também existem no Lume. É plausível oferecer motores específicos para essas etapas, respeitando o acervo e o workflow do comprador. A [Projuris](https://www.projuris.com.br/parcerias/) publica um programa de parcerias e integrações; isso é evidência de canal, não compromisso de comprar modelos nossos.

A [Central de Confiança do Projuris Empresas](https://projurishelp.atlassian.net/wiki/spaces/PE/pages/739246104/Central%2Bde%2BConfian%2Ba%2BProjuris%2BIA) declara bloqueio de provedores fora de OpenAI/Google/Anthropic via OpenRouter e ausência de treino com dados de clientes. Uma proposta de Fireworks/modelo próprio exige homologação e eventual revisão dessa política; não extrapolar esse compromisso a todos os produtos. A [Jusfy Empresas](https://jusfy.com.br/empresas/) já anuncia personalização da IA, sem permitir determinar sua arquitetura. Personalização, isoladamente, não é uma diferenciação inédita.

O [JusCalc Fácil](https://help.jusfy.com.br/manual-de-uso-juscalc-f%C3%A1cil-da-jusfy) separa extração assistida de parâmetros de cálculo determinístico. Esse desenho combina com o motor de cálculos beta do Lume. A [API Jusbrasil](https://conteudo.jusbrasil.com.br/api) tem escopo distinto do Jus IA e não disponibiliza jurisprudência/Jus IA segundo a FAQ consultada. O catálogo não deve prometer acesso a corpus que não possui ou não pode licenciar.

## Três fatos que mudam o plano

**Dados:** a Portaria CNJ 374/2026 restringe exploração comercial dos dados da API pública e bases abertas do DataJud. Aplicar a regra a pesos derivados exige análise específica; não presumir autorização para treino comercial nem estender a restrição a toda decisão judicial. [Texto integral oficial](https://www.stj.jus.br/internet_docs/biblioteca/clippinglegislacao/Prt_374_2026_CNJ.pdf).

**Profissão:** a Recomendação OAB 001/2024 orienta transparência/consentimento documentado, proteção contra treino pelo fornecedor, supervisão e revisão integral. É recomendação profissional; não transforma consentimento em base universal da LGPD. A ação sobre a Enter anunciada em 07/10/2026 reforça o risco de vender autonomia sem revisão efetiva, mas não foi confirmada decisão de mérito ou liminar concedida nesta pesquisa. [Recomendação final](https://s.oab.org.br/arquivos/2024/11/80a03f8d-e4cb-4bac-a3ea-357009f77d3f.pdf), [OAB-SP](https://www.oabsp.org.br/jornaldaadvocacia/26-10-07-1742-oab-sp-aciona-justica-contra-empresa-de-ia-para-estabelecer-limites-a-automacao-e-proteger-atividades-privativas-da-advocacia).

**Infraestrutura:** Fireworks confirma 31B IT e 26B A4B IT para fine-tuning e serving dedicado; não serverless. Suporte específico a Gemma 12B/EmbeddingGemma 2 não foi confirmado. Docs atuais exigem dedicated para LoRAs. Portanto, a recomendação de testar 12B na A100 não equivale a afirmar que o artefato poderá ser hospedado na Fireworks na configuração desejada. [31B](https://fireworks.ai/models/fireworks/gemma-4-31b-it), [26B](https://fireworks.ai/models/fireworks/gemma-4-26b-a4b-it), [LoRA](https://docs.fireworks.ai/fine-tuning/deploying-loras).

Também é necessário validar contrato de teacher. OpenAI, Anthropic e xAI restringem treinamento concorrente com outputs; a exceção OpenAI interna de classificadores/embeddings não abrange distribuição comercial a terceiros. Os termos da API DeepSeek admitem treino de outros modelos/destilação condicionado a direitos e legislação. Ver [análise dos contratos](precos-serving.md#teacher-e-dados-sintéticos).

## Evidência que falta para investir na escala

1. Uso real por tarefa: tokens, chamadas, falhas, p95, revisão e custo no Lume. Não foi acessada telemetria de clientes nesta pesquisa.
2. Corpus comercialmente autorizado e revisores com rubrica independente. Dados de inferência não serão usados como treino compartilhado por padrão.
3. Ganho de qualidade/custo útil sobre API barata, modelo base e regras/RAG. Não há benchmark de especialistas do catálogo ainda.
4. Interesse e preço aceito de um comprador externo, com integração piloto e responsabilidades definidas.
5. Configuração de serving homologada: arquitetura/checkpoint, capacidade, isolamento, regiões, retenção, mínimos e SLA.

Sem estimativas fornecidas de volume/orçamento, foram usados cenários de 10 mil, 100 mil e 1 milhão de unidades mensais. Câmbio, anotação, operação e revisão são hipóteses visíveis; não estimativas do negócio já validadas.

## Validação e escopo

Somente pesquisa, leitura de código e artefatos de análise. Não houve treino, deploy, chamada paga de modelos, teste da aplicação, servidor, build ou banco temporário. Não se alteraram arquivos do aplicativo nem alterações locais preexistentes. A leitura do código comprova presença de fluxos, não habilitação ou homologação de toda instalação. Os checks finais de conteúdo, links locais e funcionamento do painel estão registrados em [verificacao.md](verificacao.md).
