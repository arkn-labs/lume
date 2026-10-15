# Por onde começar: valor e velocidade

Recomendação de 12/10/2026: começar com **extração de campos e fatos de uma família de documentos**, com fonte literal por campo/evento. É um recorte do caso de cronologia já existente, não a promessa de resolver uma cronologia completa de muitos documentos no primeiro piloto.

O [catálogo](catalogo.md) e os [contratos atuais](../../apps/web/src/lib/document-workflows.ts) sustentam a escolha: há leitura/OCR, extração estruturada e validação de evidência no Lume. O mesmo output pode alimentar cadastro, minutas, perfis de pesquisa e formulários de cálculos. A avaliação pode conferir partes, datas parciais, valores e ausência de informação. A reutilização por diferentes consumidores é hipótese comercial; disposição de compra não foi medida.

Anexos é a segunda opção: tarefa operacional bem delimitada, fluxo implementado e medição objetiva de páginas/ordem. Pode virar a primeira se os clientes tiverem mais pacotes de anexos do que documentos a estruturar, ou se esse dataset estiver pronto. Verificador merece desenvolvimento posterior, com negativos críticos e adjudicação; uma aprovação factual errada tem custo alto. Redação pode gerar mais valor por execução, mas exige uma avaliação mais ampla.

## O gráfico e o que suas posições significam

Os pontos usam **hipóteses próprias**, explícitas em [priorizacao.json](priorizacao.json). São dez casos do estudo anterior mais o piloto estreito de extração. O eixo horizontal é prazo em dias úteis até piloto avaliado no Lume. Supõe um engenheiro, apoio jurídico e corpus autorizado disponível. Não inclui adquirir licenças, construir uma API com SLA ou esperar habilitação de provedor. Dados/revisores ausentes podem dominar o prazo.

O eixo vertical é valor de capacidade operacional potencial: `unidades mensais × minutos de preparação/retrabalho evitados × valor/hora /60`. O cenário usa 1.000 unidades por caso/mês e R$150/h, ambos ilustrativos. Não são volume observado, salário pesquisado, preço de venda ou previsão de lucro.

Faixas de minutos vão de ganho zero a um cenário de melhoria de planejamento; não são intervalos estatísticos. Um modelo pior pode ampliar retrabalho, e esse prejuízo não está precificado. O ganho a verificar é adicional em relação ao resultado atual do Lume/baseline, pois os fluxos já usam IA. O ponto central é a média da faixa, sem probabilidade atribuída. A comparação usa unidades de trabalho diferentes, explicitadas na seleção. O número ao lado do ponto só identifica o caso; não é score. Não somar o benefício das etapas: extração, busca e redação podem compartilhar o mesmo tempo de preparação.

A guarda de injeção aparece com zero valor de tempo estimado; isso não significa ausência de valor de segurança. Perdas evitadas, efeito de erros e demanda B2B não foram precificados. Embeddings usam consulta com ingestão alocada, diferente do lote de 1.000 trechos no painel financeiro anterior; o ganho deve ser validado na recuperação real.

Tempo liberado não significa caixa poupado. Economizar trabalho de alguém que continuará com o mesmo custo pode ampliar capacidade sem reduzir despesa. Custos do projeto, anotação, serving, operação, tributos e qualidade não são subtraídos do eixo vertical. O [painel TCO](painel.html) permite explorar esses componentes quando houver cotação/medição.

## Por que tokens não são o principal ganho inicial

Com a hipótese de 6.000 tokens de entrada e 500 de saída para o piloto, GPT-6 Luna custa US$0,00085 por documento em Standard/contexto curto: US$0,10/M de entrada e US$0,50/M de saída. Mil documentos custariam US$0,85, ou R$4,68 no câmbio hipotético de R$5,50. É custo do baseline, não economia garantida de um especialista. [Tarifas oficiais](https://developers.openai.com/api/docs/pricing).

Portanto, o piloto precisa demonstrar maior fidelidade ou redução de preparo/correção para justificar especialização. A H100 dedicada publicada a US$8/h daria US$5.840 em 730h, antes de outros custos e da validação de capacidade. Não pressupor que o investimento inicial será pago por diferença de tokens. [Fireworks](https://fireworks.ai/pricing).

## Recorte do primeiro piloto

- Uma família documental com fonte autorizada, por exemplo contratos ou peças iniciais adequadamente licenciadas/desidentificadas; não misturar todas as matérias no início.
- Saída: partes, datas/valores documentados, eventos/fatos, trecho e referência de origem, campos ausentes e incerteza. Distinguir alegação de fato provado; não completar datas ausentes.
- Baseline com API barata e prompt/schema atual; comparar o modelo base e um adaptador especialista no mesmo conjunto independente.
- Medir acerto por campo, citações literais, omissão/erro crítico, p95, custo e minutos reais de correção. Revisão jurídica permanece.
- Usar o menor candidato que passar a avaliação. Gemma E2B/E4B versus 12B são candidatos, não escolha final. Homologar suporte de serving separadamente.

Minha estimativa para esse escopo é 6–10 dias úteis com os pré-requisitos disponíveis. Ela é um orçamento inicial de experimento, não promessa de implementação ou prontidão comercial. Se o baseline barato já satisfizer qualidade/custo, o fine-tuning pode ser adiado até existir um erro recorrente e dados suficientes para corrigi-lo.
