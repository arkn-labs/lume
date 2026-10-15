# Método do painel financeiro

Data-base: 12/10/2026. Tarifas oficiais estão em [precos.json](precos.json) e [precos-serving.md](precos-serving.md). Tokens, volumes, custo de projeto, operação, revisão e aceitação em [cenarios.json](cenarios.json) são hipóteses editáveis, não medições nem cotações de um modelo próprio.

## O que comparar

O benefício é diferença de custo por tarefa útil sob critérios de qualidade equivalentes. Há três decisões distintas: usar um modelo base via API; treinar um especialista; reservar infraestrutura para servir esse especialista. Treino viável na A100 não torna a terceira decisão econômica.

O painel compara APIs de modelos fechados e open-weight hospedados. DeepSeek e os open weights servidos pela Fireworks continuam sendo APIs tarifadas; a licença dos pesos e a forma de cobrança são eixos diferentes. Não foi comprovada paridade de qualidade entre nenhuma das opções.

Um job deve ter unidade explícita: oito trechos para cronologia; um lote de quatro afirmações para verificação; consulta com 24 candidatos para ranking; uma minuta com seis chamadas para redação. O total de tokens já soma as chamadas. Não multiplicar esse total novamente pelo número de chamadas. As linhas da matriz são alternativas de workload, e não volumes que devam ser somados como um catálogo operando inteiro.

Embeddings têm sua própria unidade: 1.000 trechos de 400 tokens e 200 consultas de 50 tokens, totalizando 410.000 tokens. O painel compara somente tarifas de embeddings nessa seleção. Não compara um embedding com uma API generativa como se fossem produtos equivalentes.

## Fórmulas

Valores em US$. `N` é número de jobs/mês; `I`/`O` são tokens agregados/job; `R` é output de raciocínio faturável adicional/job. `pi`/`po` são tarifas por milhão. Para embeddings, `O=R=0`.

```text
b = ((I × pi) + ((O + R) × po)) / 1.000.000
b_efetivo = b × (1 + tentativas_extras) × (1 - desconto_efetivo)
revisao_api = minutos_api × custo_hora / 60
revisao_especialista = minutos_especialista × custo_hora / 60

GPU_alocada = GPUs × horas_faturadas × US$/GPU-hora × fracao_alocada
fixo_operacional = GPU_alocada + operacao_mensal
amortizacao = investimento_projeto / meses_amortizacao
fixo_TCO = fixo_operacional + amortizacao

API_mensal = N × (b_efetivo + revisao_api)
especialista_dedicado_mensal = fixo_TCO
  + N × (taxa_fallback × b_efetivo + revisao_especialista)
economia_mensal = API_mensal - especialista_mensal

custo_por_job_aceito_api = API_mensal / (N × aceitação_api)
custo_por_job_aceito_especialista = especialista_mensal / (N × aceitação_especialista)

equilibrio_jobs = fixo_TCO /
  (b_efetivo × (1 - taxa_fallback) + revisao_api - revisao_especialista)
```

Se o denominador do equilíbrio for zero ou negativo, aumentar volume não resolve naquele cenário. Reduzir aceitação pode piorar custo útil mesmo quando a inferência fica barata. Não interpretar aceitação como segurança jurídica nem como dispensa de revisar documentos.

No modo de tarifa negociada do especialista, a pessoa fornece `si`/`so` e o custo por job especializado é `(I×si+(O+R)×so)/1M`; essa tarifa é hipótese/cotação inserida, não preço Fireworks confirmado. Somam-se custo fixo de operação/projeto, fallback e revisão. Não se aplica tarifa de modelo base serverless a um LoRA próprio sem confirmar contrato.

Payback sobre custos valorizados usa investimento inicial dividido pela economia operacional mensal antes da amortização. Tempo de revisão valorizado pode representar capacidade liberada, não redução de desembolso. Esse resultado só equivale a payback de caixa quando as despesas incluídas forem efetivamente evitáveis. Não subtrair investimento integral novamente da economia que já o amortiza. Se não houver economia operacional, não há payback financeiro no cenário. Não há previsão de receita nem de disposição a pagar neste painel.

## Exemplo verificável, apenas inferência

Um job de 3.000 tokens de entrada e 500 de saída custa US$0,00055 em GPT-6 Luna: tarifas publicadas de US$0,10/M e US$0,50/M. Em GPT-6.1 Sol, US$2/M e US$10/M dão US$0,011/job. [Preços OpenAI](https://developers.openai.com/api/docs/pricing).

Uma H100 Fireworks a US$8/GPU-hora, assumindo 730 horas faturadas e uma GPU, custa US$5.840/mês. A quantidade real de GPUs depende do deployment shape, disponibilidade e artefato. Este exemplo não é cotação para Gemma 12B nem comprovação de suporte. [Fireworks](https://fireworks.ai/pricing).

| Volume do job ilustrativo | Luna | Sol | Uma H100 contínua |
| --- | --- | --- | --- |
| 10.000/mês | US$5,50 | US$110 | US$5.840 |
| 100.000/mês | US$55 | US$1.100 | US$5.840 |
| 1.000.000/mês | US$550 | US$11.000 | US$5.840 |

Sem outros custos, o equilíbrio da H100 é aproximadamente 10,62 milhões de jobs/mês contra Luna ou 531 mil contra Sol. A primeira condição exigiria cerca de 4,04 jobs/s sustentados, 12,1 mil tokens de entrada/s e 2,02 mil tokens de saída/s. São capacidades necessárias calculadas, não throughput medido. Se o hardware não suportar a carga/SLA e precisar de outra GPU, o equilíbrio sobe. Batch/cache podem reduzir ainda mais o custo da API.

## Hipóteses e limites explícitos

- O padrão usa uma H100, 730h, 100% de alocação, US$500/mês de operação e US$6.000 de investimento amortizado em 12 meses. Somente US$8/h é tarifa publicada; os demais valores são hipóteses de planejamento. Investimento representa dados, anotação, treino, engenharia e avaliação; não preço de treino de uma A100.
- Por padrão, não há redução de tokens, tempo de revisão ou aumento de aceitação atribuídos ao especialista. Fallback de 10% e aceitação de 95% dos dois lados são hipóteses visíveis, não resultados de avaliação. Revisão custa zero no padrão porque não existe valor/hora fornecido; preencher custo e tempos é necessário para TCO operacional mais completo.
- Câmbio R$5,50/US$ é hipótese editável, não cotação observada em mercado. Tributos, IOF, hedge, markup de intermediários, storage, OCR, embeddings adicionais, web/tools, observabilidade, egress, suporte extraordinário e custos de indisponibilidade não entram automaticamente. Incluir itens relevantes na operação ou em cotação separada.
- Tarifas são Standard, sem assumir cache/batch. O campo desconto efetivo é um ajuste manual, não simulação exata de cache writes, reads, TTL e armazenamento. Notas por modelo alertam contexto longo, promoção, pico/offpeak e output de raciocínio. Não aplicar rate curto a prompt longo nem promoções de 2026 à projeção de 2027 sem atualizar.
- GPU tem custo por tempo alocado: retries podem consumir capacidade mesmo quando não aumentam a fatura na hora. Necessidade de novas réplicas deve ser medida em carga real, com p95, concurrência e SLA. Pool/compartilhamento reduz custo atribuído, mas exige suportar os modelos juntos; não é ganho automático.
- Rate próprio por token e throughput de Gemma/EmbeddingGemma especializados não foram medidos ou cotados. CPU/GPUs menores e scale-to-zero podem mudar bastante a economia, principalmente embeddings, mas não há preço/latência homologados neste estudo.
- Ganhos de revisão humana podem dominar economia de tokens. Exemplo de cenário: economizar dois minutos, com trabalho a US$30/h, vale US$1/job; é hipótese que precisa de estudo de tempo e não autoriza reduzir a revisão exigida.

## Critério financeiro para treinar

Treinar quando houver erro/latência/revisão que gere valor mensurável e dados autorizados para corrigi-lo. Hospedar dedicado quando o tráfego contratado e a carga medida sustentarem os custos e o SLA. Uma API pequena genérica pode ser a melhor solução no começo; um especialista pode justificar preço por qualidade, privacidade ou operação, mesmo sem ser o mais barato por token.

O piloto deve registrar `tokens`, tentativas, duração/p95, fallback, output aceito, minutos de correção e erro grave por tarefa/modelo. O Lume já possui `ai_usage` e planos por tarefa, mas não foi coletada telemetria real neste trabalho. O painel deve ser recalibrado com essa medição antes de um compromisso de margem ou capacidade.
