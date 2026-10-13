# Decisão entre os desenhos

A decisão abaixo foi implementada nas etapas 1–3; consulte [implementação](implementacao.md) para código, cobertura e verificações. As alternativas continuam arquivadas.

Comparação de 13/10/2026 com a skill architect. Três candidatos independentes foram produzidos depois da leitura dos domínios existentes; o agente principal e um revisor separado leram os três integralmente. O revisor recomendou A, concordando com a preferência do principal. Os documentos candidatos são alternativas arquivadas, não contratos selecionados nem implementações.

## Problema e uso

A Pesquisa precisa transformar uma versão privada escolhida em questões e julgados verificáveis, conservando políticas, custos e histórico. A pessoa pesquisa tema/número diretamente ou prepara uma peça, revisa questões e busca numa ação. O chamador inicia e acompanha uma identidade; não coordena extrator, várias buscas, modelo e charging.

## Forma escolhida

Base [A, operação pertencente à Pesquisa](alternativas/a-sessao-pesquisa.md). O agregado documental possui snapshot, revisão, conjunto de candidatos, avaliação e publicação. Usa executor Node existente e mantém corpus, arquivos, contabilização e gate de caso nos donos atuais. A superfície pública contém somente ações de produto, com contratos discriminados e validação na fronteira.

A interface é profunda porque esconde captura/extração, proteção de acesso, fanout, deduplicação, fontes, avaliação, leases e conclusão paga. Estados/revisões visíveis são decisões que a pessoa precisa entender. Não expor query interna, resultado de provedor, lease ou storage locator como opções de ferramenta.

## Comparação do revisor

Notas relativas aos candidatos como escritos, antes das correções incorporadas no design final. Não representam percentual de paridade ou qualidade jurídica.

| Critério, 0 a 5 | A | B | C |
| --- | --- | --- | --- |
| Entrada imutável e autoridade | 4,5 | 4 | 3,5 |
| Integração e gate do caso | 4 | 3,5 | 3,5 |
| Interface e dono do estado | 4 | 2,5 | 3 |
| Recuperação/filtros/evidência | 3 | 3 | 2,5 |
| Retomada/cancelamento/cobrança | 3 | 3 | 3 |
| UX e entrega verificável | 3,5 | 3 | 3 |
| Soma relativa | 22 | 19 | 18,5 |

## Enxertos e rejeições

De [C, plano revisado](alternativas/c-plano-questoes.md), incorporar questões com identidades e evidências, revisão imutável, consultas visíveis e confirmação por revisão. Rejeitar os filhos de busca públicos: acrescentariam regras de cache, autorização, paginação e histórico para trabalho que pertence ao mesmo pedido. Recibos internos por questão fornecem auditabilidade sem outro recurso público.

De [B, workflow documental](alternativas/b-fluxo-documento.md), incorporar a publicação de resultados e estado terminal na mesma transação com fence, e a união explícita de destinos/estados. Rejeitar a ampliação de `ai_run` como dono desta operação. Os runs atuais publicam artefatos; adaptar destinos, preparação, retries e apresentação exigiria mais contratos que o domínio Pesquisa necessita. Isso não significa que execução e publicação jamais possam ter donos diferentes; significa que aqui a duplicação não compra uma capacidade necessária.

Corrigir A e os demais em quatro pontos. Tribunais múltiplos, tipos, número e ordem fazem parte do contrato-alvo, não uma melhoria indefinida depois do documento. Conceitos jurídicos revisados pela pessoa não precisam aparecer literalmente na peça; sua autoria e base devem ser distinguidas de fatos documentais. Contrapontos precisam de orçamento de recuperação próprio, sem premiar concordância. A cobrança/checkpoint local deve ser coordenada antes do lançamento pago.

Todos os candidatos propuseram conservar o runtime atual e interromper após despacho incerto. Esse estado é honesto e permanece necessário para rede/provedor; rejeitar usá-lo como substituto de conclusão local atômica. Incorporar o UUID de uso estável e completion opt-in propostos pelo revisor, preservando a contabilidade existente. Também impedir retries implícitos do SDK: uma invocação do helper não demonstra um só despacho externo.

## Trocas aceitas

- Aceitar revisão das questões em troca de recorte/fatos/consultas conferíveis; uma ação confirma e busca.
- Aceitar corpus/fanout limitados em troca de custo, evidência e cobertura descritos; não exigir novo cluster.
- Aceitar snapshot privado de texto em troca de reabertura fiel, com políticas e lifecycle próprios.
- Aceitar uma extensão pequena no runtime para completion pago, em troca de não deixar cobrança comprometida sem outcome persistido.
- Aceitar despacho incerto sem retry automático quando a resposta do provedor não pode ser recuperada; nenhuma transação local garante execução exatamente uma vez fora do banco.

## Fontes, modelos e limites

Os exploradores de código trabalharam apenas por leitura. As chamadas iniciais ao provider Claude retornaram rate limit; os papéis posteriores usaram os fallbacks configurados em `p3-models.md`, resolvidos no catálogo ativo. Candidatos A/revisor usaram GPT-6-Astra; B/C usaram GPT-6.1-Sol. Essa é a configuração da investigação, não a escolha dos modelos de IA do produto.

A leitura de comportamento está em [base-existente.md](base-existente.md). O design não desloca os donos de storage, fonte, créditos ou política; por isso não houve investigação histórica de motivação ou consulta a trackers/observabilidade para justificar uma mudança de dono. Não foram consultados produção, corpus/configuração ativos ou outro escritório.

## Riscos definidos e próximo passo

Limites e qualidade precisam dos ensaios de [validação](validacao.md). Primeiro construir contrato/filtros/identificadores e snapshots de resultados; depois a operação documental com autoridade e completion pago, antes de ligar IA. Esse é o próximo trabalho autorizado por uma solicitação de implementação futura; esta entrega permanece documental.

Os contratos finais estão em [README](README.md), [contratos](contratos.md) e [execução](execucao.md). Eles prevalecem sobre as alternativas arquivadas.
