# Preços, treinamento e implantação de modelos jurídicos

Consulta em 12/10/2026. Fontes primárias oficiais. Valores em USD, antes de tributos, câmbio e taxas de pagamento. A tabela legível e o conjunto de dados em [precos.json](precos.json) servem ao painel de cenários. Os custos de especialistas próprios ficam nulos até uma medição. Não houve treino, implantação, chamada de API paga ou teste local.

## Veredito para o catálogo B2B

A proposta precisa competir com APIs econômicas atuais, além dos modelos de fronteira. Um modelo especialista tem valor quando aumenta a taxa de tarefas corretas, reduz revisão, preserva evidências e cumpre requisitos de implantação. A arquitetura e a licença do checkpoint precisam ser compatíveis com o provedor escolhido antes do investimento no dataset.

Usar um modelo com pesos abertos por uma API continua sendo inferência contratada. DeepSeek V4.1 Flash e V4 Pro disponibilizam pesos sob MIT. Não os classifique como modelos fechados só porque a comparação usa suas APIs. Já um provedor vender inferência de modelos abertos não demonstra que cada entrada de seu catálogo tenha licença aberta. [DeepSeek V4.1 Flash](https://huggingface.co/deepseek-ai/DeepSeek-V4.1-Flash), [DeepSeek V4 Pro](https://huggingface.co/deepseek-ai/DeepSeek-V4-Pro).

Gemma 4 e EmbeddingGemma 2 publicam licença Apache 2.0 nos próprios model cards. Isso permite desenvolver a oferta comercial dentro dos termos da licença; não comprova a autorização sobre documentos usados no treinamento nem suporte técnico da Fireworks. Ao distribuir pesos derivados, preserve a licença, avisos aplicáveis e registro de modificações. [Gemma 4](https://ai.google.dev/gemma/docs/core/model_card_4), [EmbeddingGemma 2](https://ai.google.dev/gemma/docs/embeddinggemma/model_card_2).

## Preços de referência

Tarifas por milhão de tokens de entrada e saída. Standard, sem cache, contexto curto e somente texto, exceto quando indicado. Os detalhes e as fontes por registro estão no JSON.

| Provedor | Modelo | Entrada | Saída | Condição |
| --- | --- | ---: | ---: | --- |
| OpenAI | GPT-6 Luna | 0,10 | 0,50 | Standard |
| OpenAI | GPT-6.1 Sol | 2,00 | 10,00 | Standard |
| OpenAI | GPT-6 Astra | 10,00 | 50,00 | Standard |
| Anthropic | Haiku 5.5 | 0,10 | 0,50 | Prompt até 100 mil |
| Anthropic | Sonnet 5.5 | 2,00 | 10,00 | Standard |
| Anthropic | Opus 5.5 | 4,00 | 20,00 | Standard |
| Anthropic | Fable 5.1 | 10,00 | 50,00 | Standard |
| xAI | Grok Build 0.1 | 1,00 | 2,00 | Desenvolvimento, adequação jurídica a validar |
| xAI | Grok 4.3 | 1,25 | 2,50 | Prompt abaixo de 200 mil |
| xAI | Grok 4.7 | 2,00 | 6,00 | Prompt abaixo de 200 mil |
| DeepSeek | V4.1 Flash | 0,30 | 1,20 | Pico |
| DeepSeek | V4.1 Flash | 0,15 | 0,60 | Fora do pico |
| DeepSeek | V4 Pro 0813 | 1,32 | 3,96 | Pico |
| DeepSeek | V4 Pro 0813 | 0,66 | 1,98 | Fora do pico |
| Google | Gemini 3.1 Flash-Lite | 0,25 | 1,50 | Texto |
| Google | Gemini 3.5 Flash-Lite | 0,30 | 2,50 | Standard |
| Google | Gemini 3.8 Flash | 0,75 | 3,75 | Promoção até 31/12/2026 |
| Google | Gemini 3.1 Pro Preview | 2,00 | 12,00 | Prompt até 200 mil |
| Fireworks | Nemotron 3.5 Lightning 30B A3B | 0,05 | 0,20 | Serverless Standard |
| Fireworks | GLM 5.3 Flash | 0,15 | 0,50 | Serverless Standard |
| Fireworks | GPT-OSS 120B | 0,15 | 0,60 | Serverless Standard |
| Fireworks | Qwen 3.8 Max | 2,00 | 6,00 | Serverless Standard |
| Fireworks | DeepSeek V4.1 Flash | 0,30 | 1,20 | Docs de preço atuais |

Fontes dos blocos da tabela: [OpenAI](https://developers.openai.com/api/docs/pricing), [Anthropic](https://platform.claude.com/docs/en/about-claude/pricing), [xAI](https://docs.x.ai/developers/pricing), [DeepSeek](https://api-docs.deepseek.com/quick_start/pricing/), [Google](https://ai.google.dev/gemini-api/docs/pricing), [Fireworks](https://docs.fireworks.ai/serverless/pricing).

GPT-5 Mini e Nano continuam com preços documentados de US$0,25/2 e US$0,05/0,40, mas suas páginas dizem Deprecated. Mantive os registros como referências legadas, sem recomendá-los para uma nova dependência. [Mini](https://developers.openai.com/api/docs/models/gpt-5-mini), [Nano](https://developers.openai.com/api/docs/models/gpt-5-nano).

### Cache, contexto e ferramentas

OpenAI publica Batch/Flex à metade do Standard e preços superiores para contexto longo. No Standard, Luna longo custa US$0,20/0,75; Sol US$4/15; Astra US$20/75. A página consultada separa curto/longo, mas não confirmou de forma inequívoca o limiar nos trechos extraídos. Não codificar um limiar inferido. [OpenAI](https://developers.openai.com/api/docs/pricing).

Haiku 5.5 passa a US$0,50/2,50 quando o prompt excede 100 mil tokens, contando leituras e escritas de cache. Claude Batch custa metade. A documentação avisa que o tokenizer dos modelos recentes produz aproximadamente 30% mais tokens para o mesmo texto, com variação por conteúdo. A comparação deve contar o português jurídico em cada tokenizer. [Anthropic](https://platform.claude.com/docs/en/about-claude/pricing).

Grok 4.7 a partir de 200 mil tokens custa US$4/12. Grok 4.3 tem Batch 20% menor; 4.7 não tem desconto listado. Grok 4.7 Fast não é um SKU da API pública. Serviços regionais dos EUA acrescentam 10%. [xAI](https://docs.x.ai/developers/pricing).

DeepSeek usa pico 01h–04h e 06h–10h UTC em dias úteis, exceto feriados chineses. No Brasil, a conversão usual UTC−3 resulta em 22h–01h e 03h–07h, com mudança de dia no primeiro intervalo. O horário e as tarifas foram confirmados por leitura HTTP da página atual. O snippet indexado omitia a exceção de feriados. [DeepSeek](https://api-docs.deepseek.com/quick_start/pricing/).

Gemini 3.8 Flash dobra a tarifa publicada em 01/01/2027. Pro Preview acima de 200 mil custa US$4/18. Cache tem cobrança de armazenamento adicional; Batch reduz a tarifa padrão pela metade. [Google](https://ai.google.dev/gemini-api/docs/pricing).

A contagem de saída precisa incluir pensamento cobrado. OpenAI e Claude explicitam que raciocínio pode custar mesmo quando não aparece na resposta final. O preço do texto final sozinho subestima a fatura. [OpenAI reasoning](https://developers.openai.com/api/docs/guides/reasoning), [Claude thinking](https://platform.claude.com/docs/en/build-with-claude/thinking-steering-and-cost).

Busca web, armazenamento, downloads e outras ferramentas também têm tarifas próprias. Os valores do painel por token excluem essas despesas. Na xAI, por exemplo, Web Search custa US$5 por mil chamadas. Calcule pelo total de chamadas da tarefa, não pela contagem de pedidos do usuário. [Ferramentas xAI](https://docs.x.ai/developers/pricing).

### Embeddings

| Provedor | Modelo | US$/milhão de tokens de entrada |
| --- | --- | ---: |
| OpenAI | text-embedding-3-small | 0,02 |
| OpenAI | text-embedding-3-large | 0,13 |
| Google | gemini-embedding-2, texto | 0,20 |
| Fireworks | Qwen3 Embedding 8B | 0,10 |
| Próprio | EmbeddingGemma 2 ajustado | Não medido |

Fontes: [OpenAI small](https://developers.openai.com/api/docs/models/text-embedding-3-small), [OpenAI large](https://developers.openai.com/api/docs/models/text-embedding-3-large), [Google](https://ai.google.dev/gemini-api/docs/pricing), [Fireworks](https://docs.fireworks.ai/guides/querying-embeddings-models).

Uma ingestão de 100 milhões de tokens custa US$2 no OpenAI small ou US$10 no Qwen3 8B antes de demais despesas. São cálculos das tarifas, sem garantia de qualidade equivalente. Isso torna fraco o argumento de treinar embeddings apenas para economizar inferência. A oportunidade comercial precisa vir da recuperação jurídica melhor, do contexto necessário ao gerador, do isolamento de implantação ou da redução de armazenamento/revisão.

## O que a Fireworks suporta de fato

| Checkpoint | Inferência dedicada | Treinamento no catálogo | Serverless | Evidência |
| --- | --- | --- | --- | --- |
| Gemma 4 31B IT | Sim | Sim | Não | [Modelo oficial](https://fireworks.ai/models/fireworks/gemma-4-31b-it) |
| Gemma 4 26B A4B IT | Sim | Sim | Não | [Modelo oficial](https://fireworks.ai/models/fireworks/gemma-4-26b-a4b-it) |
| Gemma 4 E4B pre-trained | Sim | Não | Não | [Modelo oficial](https://fireworks.ai/models/fireworks/gemma-4-e4b) |
| Gemma 4 E4B IT | Não confirmado | Não confirmado | Não confirmado | Não confundir com o pre-trained acima |
| Gemma 4 12B | Não confirmado | Não confirmado | Não confirmado | Catálogo público consultado |
| EmbeddingGemma 2 | Não confirmado | Não confirmado | Não confirmado | Upload genérico não confirma arquitetura |

E4B no catálogo tem 8B de parâmetros totais e 4,5B efetivos. A descrição chama o modelo de multimodal, mas os campos funcionais dizem que imagem, function calling e fine-tuning não são suportados. Para o plano de produto, considero os campos funcionais e exijo confirmação antes de prometer essas capacidades. [E4B Fireworks](https://fireworks.ai/models/fireworks/gemma-4-e4b).

Não encontrar 12B/EmbeddingGemma 2 não comprova indisponibilidade. É uma pendência concreta de validação com o fornecedor. O programa deve ter um caminho alternativo para servir os pesos e não depender de uma família genérica denominada Gemma.

As docs atuais dizem que LoRA, treinado na Fireworks ou importado, exige implantação dedicada. Multi-LoRA compartilha o mesmo modelo-base entre adaptadores, mas requer BF16; FP8 e FP4 não aceitam addons. Um adaptador único pode ser incorporado por live merge. Para exportar, unir base e adaptador em BF16 antes de quantizar e usar exatamente a versão da base do treinamento. [Implantação de LoRA](https://docs.fireworks.ai/fine-tuning/deploying-loras).

A homepage afirma que modelos ajustados têm o mesmo preço da base; blogs de 2024 também descrevem serverless LoRA. Essas frases não justificam uma tarifa serverless para um adaptador jurídico próprio contra as docs atuais. A página de modelo e as docs de implantação prevalecem nesta análise. [Homepage de preços](https://fireworks.ai/pricing), [Docs atuais](https://docs.fireworks.ai/fine-tuning/deploying-loras).

### Custo dedicado e comportamento operacional

| GPU | US$/GPU-hora | 730 horas, uma GPU |
| --- | ---: | ---: |
| H100 80 GB | 8,00 | 5.840 |
| H200 141 GB | 8,00 | 5.840 |
| B200 180 GB | 13,00 | 9.490 |
| B300 288 GB | 15,00 | 10.950 |
| GB300 288 GB | 20,00 | 14.600 |

Fireworks publica cobrança por GPU-segundo, startup sem cobrança e adicional de 50% para região restrita. Os valores mensais acima são multiplicações, não proposta comercial. Não achei um mínimo financeiro atual obrigatório de implantação nem tarifa de A100 na tabela. O número mínimo de GPUs depende da shape validada. [Preços Fireworks](https://fireworks.ai/pricing).

Autoscaling tem mínimo de réplicas zero como padrão, inatividade padrão de uma hora e intervalo mínimo de cinco minutos para scale-to-zero. Enquanto a GPU existe, a ociosidade anterior ao scale-to-zero conta na capacidade provisionada. Uma chamada após zerar devolve 503 e inicia subida; o cliente precisa retentar minutos depois. Não modelar isso como capacidade instantânea para chat. [Autoscaling](https://docs.fireworks.ai/deployments/autoscaling).

GPU suportada não significa que qualquer checkpoint rode nela. A Fireworks valida combinações de modelo, precisão, contagem de GPU e shape. Não fixar uma H100 para todos os modelos com base somente no tamanho do arquivo. [Deployments](https://docs.fireworks.ai/guides/ondemand-deployments).

Não confirmei SLA contratual universal para essa configuração self-service. O estudo oficial com sucesso de 99,992% em deployments multi-region diz expressamente que é observacional e não uma promessa universal de uptime. O SLA do produto B2B precisa vir do contrato e da arquitetura operada, com redundância e fallback quando necessários. [Estudo oficial](https://fireworks.ai/blog/multi-region-deployment).

### Exemplos financeiros, sem benchmark

Hipótese didática: uma tarefa usa 3.000 tokens de entrada e 500 de saída cobrada, sem cache, sem ferramentas e sem falhas.

| Alternativa | US$/tarefa | 10 mil tarefas | 100 mil | 1 milhão |
| --- | ---: | ---: | ---: | ---: |
| Luna ou Haiku curto | 0,00055 | 5,50 | 55 | 550 |
| Sol ou Sonnet | 0,011 | 110 | 1.100 | 11.000 |
| Opus 5.5 | 0,022 | 220 | 2.200 | 22.000 |
| Grok 4.7 | 0,009 | 90 | 900 | 9.000 |
| Fireworks Nemotron Lightning | 0,00025 | 2,50 | 25 | 250 |
| Uma H100 ligada 730 horas | Depende do volume | 5.840 | 5.840 | 5.840 |

A linha de H100 pressupõe que a capacidade seja suficiente em cada cenário; essa hipótese não foi medida. Não comprova que um especialista terá a mesma qualidade dos modelos comparados.

Só para igualar US$5.840 à tarifa de Luna nesse formato, seriam necessárias cerca de 10,62 milhões de tarefas mensais. Isso exige aproximadamente 4,04 tarefas por segundo continuamente, com 12,1 mil tokens de entrada e 2,02 mil de saída por segundo. São requisitos matemáticos, não resultados de uma A100 ou H100. Treino, operação, redundância e revisão elevam o limiar.

O benefício financeiro mais plausível nesta fase é aumentar qualidade e reduzir chamadas de modelos caros. Uma extração correta que poupa uma revisão cara pode valer mais que sua economia de tokens. Meça custo por tarefa aceita pelo advogado, incluindo recusas, retrabalho e fallback. Uma taxa de fallback baixa com erro crítico oculto não é sucesso.

## Empacotamento e implantação

Para upload custom, a Fireworks exige configuração, pesos Hugging Face, tokenizer e arquivos completos dos processadores multimodais. Não aceita quantization_config em config.json. O adapter_config deve usar rank entre 4 e 64 e módulos suportados; embed_tokens não é suportado. Preserve chat template, tokens especiais e configuração de geração. Upload embedding usa flag própria, mas não comprova suporte a uma arquitetura específica. [Custom models](https://docs.fireworks.ai/models/uploading-custom-models).

O processo recomendado é congelar o contrato de saída e a versão da base, treinar, salvar adaptador e tokenizer, rodar avaliação no artefato exportado e repetir no runtime de produção. Quantização, merge e mudança de template podem alterar o comportamento; medir o modelo final, não apenas o notebook.

A alternativa para Gemma é um container com vLLM e endpoint compatível com OpenAI. A receita oficial documenta E2B, E4B, 31B e 26B A4B. A receita aberta nesta consulta não inclui o 12B; validar sua versão do runtime separadamente. A alternativa resolve controle de implantação, mas transfere operação e capacidade ao negócio. [vLLM Gemma 4](https://docs.vllm.ai/projects/recipes/en/stable/Google/Gemma4.html).

Para EmbeddingGemma 2, o Google publica fine-tuning e inferência com Sentence Transformers. O export precisa preservar os módulos, mean pooling, projeção, normalização e instruções de consulta/documento. Ao trocar o modelo ou suas dimensões, gere novamente o índice compatível. Não comparar vetores de versões diferentes como se pertencessem ao mesmo espaço. [Fine-tuning oficial](https://ai.google.dev/gemma/docs/embeddinggemma/fine-tuning-embeddinggemma-with-sentence-transformers), [Inferência oficial](https://ai.google.dev/gemma/docs/embeddinggemma/inference-embeddinggemma-with-sentence-transformers).

Minha recomendação de catálogo é manter uma base pequena comum com adaptadores de tarefas compatíveis, compartilhar GPU quando isso reduzir capacidade ociosa e separar o serviço de embeddings. Uma GPU exclusiva para cada especialidade tende a multiplicar custo fixo antes de haver demanda. Um contrato por tarefa, como extrair ato processual com evidência, permite trocar o motor sem quebrar integrações B2B.

O gateway comercial deve cobrar pelo resultado aceito ou por volume com orçamento previsível, expor versão, evidências e razão de recusa, e preservar a política do cliente. Precisa registrar tokens faturados, custo, latência, versão e erro, sem colocar conteúdo sigiloso em logs compartilhados. Nenhuma chamada de modelo deve escolher ou autorizar office_id, envio, exclusão ou pagamento. A autorização continua no servidor do produto.

## Teacher e dados sintéticos

| Teacher via serviço contratado | Situação para treinar catálogo vendido a terceiros |
| --- | --- |
| OpenAI | Restrição concorrencial; exceção interna não cobre distribuição comercial de classificador/embedding |
| Anthropic | Aprovação expressa necessária para treinamento de modelo concorrente |
| xAI | AUP proíbe modelos/produtos concorrentes e destilação de outputs |
| DeepSeek | Termos da API autorizam treinar outros modelos e destilação, condicionados a lei e direitos |
| Modelo aberto executado no próprio runtime | Conferir licença específica, dados e restrições do operador de infraestrutura |

OpenAI Services Agreement, 3.3(e), restringe modelos concorrentes. A definição Permitted Exception admite classificação/embedding quando não distribuídos nem comercializados a terceiros, e ajuste dos modelos dos próprios serviços OpenAI. O plano B2B descrito não cabe na primeira exceção. Propriedade do output não elimina a restrição de uso. [Acordo OpenAI](https://openai.com/policies/services-agreement/).

Anthropic D.4 exige aprovação expressa para uso dos serviços em produto concorrente, inclusive treinamento de modelos. Seu contrato também impede Anthropic de treinar modelos no conteúdo comercial do cliente. São questões diferentes. [Termos Anthropic](https://www.anthropic.com/legal/commercial-terms).

AUP da xAI proíbe desenvolver modelos/produtos concorrentes com serviço/output e destilar dados/outputs. A restrição é incorporada pelos termos enterprise. [AUP](https://x.ai/legal/acceptable-use-policy), [Enterprise](https://x.ai/legal/terms-of-service-enterprise).

DeepSeek Open Platform Terms 4.2(3) permite explicitamente treinar outros modelos e destilação. Isso não autoriza introduzir material de terceiros sem direitos, nem elimina sigilo ou obrigações de dados. [Termos da API DeepSeek](https://cdn.deepseek.com/policies/en-US/deepseek-open-platform-terms-of-service.html).

Recomendação: dados escritos e revisados por especialistas, fontes próprias autorizadas e professores com licença/contrato compatível. Registre a origem por exemplo. Separe dados sintéticos de dados humanos no treinamento e na avaliação. Não usar o teacher como único juiz do seu próprio aluno. O conjunto de avaliação deve conter casos independentes com adversidades e recusas. Um especialista que imita uma resposta juridicamente errada aprende o erro.

## Colab e custo do desenvolvimento

O equipamento mostrado é útil para experimentar, mas a FAQ não publica uma tarifa universal estável de A100 por hora. Hardware e disponibilidade variam; os planos usam compute units. Sessões em geral vão até 12 horas, e Pro+ pode ir a 24 horas com unidades suficientes. Medir unidades consumidas, valor pago e tempo efetivo, salvar checkpoints e ensaiar retomada. Não usar custo zero de uma sessão como custo econômico recorrente. [FAQ Colab](https://research.google.com/colaboratory/faq.html).

A FAQ distingue também ferramentas generativas do notebook: prompts, código, outputs e feedback podem ser usados para melhorar produtos e lidos por revisores. Evitar conteúdo pessoal ou sigiloso nesses prompts. Isso descreve o assistente generativo do Colab, não prova que todo arquivo local de treinamento seja automaticamente usado por ele. Avaliar separadamente acesso, armazenamento e termos do runtime. [FAQ Colab](https://research.google.com/colaboratory/faq.html).

A Fireworks publica SFT LoRA a US$0,50 por milhão de tokens de treino até 16B; US$3 para 16,1B–80B. Treino por todos os parâmetros dobra esses valores. O custo considera tokens e épocas; traces e imagens alteram a conta. Um dataset de 5 milhões de tokens por três épocas em um modelo elegível até 16B teria US$7,50 de tarifa de treino LoRA pela multiplicação publicada. Isso não confirma que Gemma 12B seja elegível. [Tarifas de treino](https://fireworks.ai/pricing).

O orçamento de desenvolvimento precisa incluir criação/revisão do dataset, avaliação, engenharia, armazenamento, experimentos fracassados, manutenção regulatória e regressão. Em tarefas jurídicas, o custo de anotação confiável pode dominar GPU e tokens. O plano comercial deve amortizar esse investimento e o custo de suporte, sem prometer que fine-tuning entrega economia de inferência por si só.

## Pendências antes da decisão de infraestrutura

1. Obter a matriz da Fireworks para Gemma 12B, E4B IT e EmbeddingGemma 2, com shape, modalidade, upload e fine-tuning.
2. Medir um lote representativo de cada tarefa no modelo pequeno sem ajuste, no ajustado e nas APIs econômicas e de fronteira.
3. Contar tokens reais em pt-BR, raciocínio cobrado, chamadas de ferramenta e cache.
4. Medir capacidade sustentada, concorrência, latência, qualidade e consumo em artefatos exportados.
5. Separar custos fixos, GPU variável, anotação, revisão, fallback, redundância e reindexação.
6. Confirmar contrato de dados, teacher, suboperadores, SLA e direitos de redistribuição.

## Verificações desta pesquisa

Leitura do README e das referências locais de modelos/cobrança antes do fallback para documentação OpenAI. Conferência de fontes oficiais em 12/10/2026. JSON validado por parser e verificação de IDs únicos, fontes HTTPS e valores não negativos. Não houve lint, typecheck, testes, e2e ou build, pois a entrega alterou somente documentação e dados da pesquisa.
