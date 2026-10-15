# Catálogo de especialistas jurídicos: proposta para o Lume e para APIs B2B

Pesquisa de 12/10/2026. Este documento propõe produtos e critérios de decisão; não registra modelos já treinados nem resultados de produção. O inventário foi lido no workspace de HEAD `d84628f2fdd59b20f4c05fa3bf1e64d9651eb2fd`, com alterações locais preexistentes. Não foram consultados dados privados de clientes nem iniciado o aplicativo.

## Decisão de produto

A tese comercial faz sentido se cada modelo resolver uma tarefa delimitada e demonstrar vantagem em qualidade, custo total, latência ou controle dos dados. "Modelo jurídico brasileiro" é amplo demais como primeiro produto. Proponho começar por extração factual, verificação de evidência e ranking, com o Lume como cliente de validação. Redação jurídica e automação de operações vêm depois. Esta ordem é uma recomendação estratégica, não evidência de intenção de compra dos concorrentes.

O ativo defensável seria o conjunto de dados autorizados, rubricas anotadas por profissionais, avaliação independente, contratos estáveis e integração operacional. Um adaptador de pesos, isoladamente, não prova vantagem comercial. A comparação deve incluir regras determinísticas, modelo base com prompt, RAG sem fine-tuning, API generalista barata e modelo maior.

## O que já existe no código

| Superfície | Evidência local | Implicação para o catálogo |
| --- | --- | --- |
| Modelos por tarefa | [`ai-tasks.ts`](../../apps/web/src/lib/ai-tasks.ts), [`ai-assignments-core.ts`](../../apps/web/src/lib/ai-assignments-core.ts) | Existem 11 tarefas generativas/transcrição em seis grupos, com herança e fixação do plano de execução na fila. Já há uma separação útil para testar especialistas. |
| Cronologias e minutas | [`document-workflows.ts`](../../apps/web/src/lib/document-workflows.ts), [`shared-writing.ts`](../../apps/web/src/lib/documents/shared-writing.ts) | Extração e redação exigem evidência literal; o fluxo distingue fatos do cliente de julgados de outros processos. |
| Anexos de petição | [`annexes.ts`](../../apps/web/src/lib/annexes.ts), [`README do app`](../../apps/web/README.md) | O modelo planeja intervalos a partir de OCR; recorte e geração de PDF são operações do código após revisão. |
| Cofre e RAG | [`retrieval.ts`](../../apps/web/src/lib/knowledge/retrieval.ts), [`indexing.ts`](../../apps/web/src/lib/knowledge/indexing.ts) | Busca híbrida, controle de acesso, geração de índice e fallback. Modelo/dimensão são fixados no índice. |
| Julgamentos tipados | [`typesafe/rerank.ts`](../../apps/web/src/lib/typesafe/rerank.ts), [`verification-contracts.ts`](../../apps/web/src/lib/typesafe/verification-contracts.ts), [`agenda.ts`](../../apps/web/src/lib/typesafe/agenda.ts) | Ranking, suporte factual e interpretação da Agenda já têm contratos, modos de avaliação e limites. O transporte é TypeSafe; não basta trocar um ID de modelo. |
| Pesquisa e pertinência | [`case-assessment-contracts.ts`](../../apps/web/src/lib/research/case-assessment-contracts.ts), [`research-rerank.ts`](../../apps/web/src/lib/typesafe/research-rerank.ts) | Questão jurídica, fatos, contexto processual, posição sobre tese e suficiência são dimensões distintas. Pertinência não significa probabilidade de êxito. |
| E-mail e comunicação | [`triage-contracts.ts`](../../apps/web/src/lib/google/gmail/triage-contracts.ts), [`Manual`](../manual-lume.md) | Categoria/prioridade/incerteza, resumos e sugestões de resposta; WhatsApp depende de habilitação e confirmação de envio. |
| Cálculos e honorários | [`calc/engine.ts`](../../apps/web/src/lib/calc/engine.ts), [`Manual`](../manual-lume.md) | Cálculo versionado e índices verificáveis ficam no código. O modelo pode ajudar a preencher premissas, não substituir a matemática nem a decisão jurídica. |
| Revisão e autorização | [`document-human-review.ts`](../../apps/web/src/lib/document-human-review.ts), [`content-admission.ts`](../../apps/web/src/lib/content-admission.ts), [`context.ts`](../../apps/web/src/lib/application/context.ts) | Revisão por versão e revalidação antes de enviar conteúdo ao provedor. `lume_enabled` autoriza uso do assistente no caso; não comprova licença para treinar produto compartilhado. |
| Provedores | [`ai-provider-names.ts`](../../apps/web/src/lib/ai-provider-names.ts), [`ai-providers.ts`](../../apps/web/src/lib/ai-providers.ts) | Fireworks e xAI não são provedores diretos do catálogo atual. Seriam necessários adaptadores próprios ou um gateway homologado. |

"Existe no código" não significa que toda instalação tenha a conexão, o worker, a fonte ou a feature habilitados. O [Manual](../manual-lume.md) contém limites que devem continuar visíveis. O README raiz ainda descreve honorários sem emissão bancária; o manual e o código mais novos apresentam Asaas. Use a versão atual da implementação ao preparar proposta comercial.

## Casos de uso e produtos sugeridos

### 1. Extração factual e cronologia, prioridade inicial

**No Lume:** `extraction.chronology_facts` e `extraction.chronology_review`. **API possível:** `/v1/legal/facts:extract`, com eventos, datas completas ou parciais, pessoas, valores, fonte, citação e lacunas. Beneficiários potenciais: gestão de autos, preparação de peças e análise documental dos três concorrentes.

Treinar com pares documento → fatos anotados e casos negativos: data ausente, OCR ruim, versões contraditórias, alegação sem prova, cabeçalho confundido com evento. Começar comparando Gemma 4 E2B/E4B e 12B com LoRA/QLoRA, sem assumir que o maior ganha no custo total. A cronologia completa requer cobertura de todos os trechos relevantes; RAG top-k não garante essa cobertura.

Avaliar precisão e recall por campo/evento, fidelidade de datas/valores, validade literal de citações, cobertura e abstenção. Separar por processo e família documental. Bloquear saída com citação inventada ou preenchimento de data desconhecida. **Hipóteses a medir:** custo de leitura por documento e tempo de correção manual. O especialista pode exigir mais chamadas, e não menos.

### 2. Verificador factual, prioridade inicial

**No Lume:** verificação documental e checklist humano. **API:** `/v1/legal/evidence:verify`, com `supported`, `unsupported`, `contradicted`, `insufficient_context`, fonte e limitação. Útil para redação assistida e conferência de documentos em qualquer legaltech.

Dados: afirmação + evidência + rótulo adjudicado. Negativos precisam incluir troca de signatário, valor errado, omissão de condição, documento revogado e atribuição de fatos de outro processo ao cliente. Comparar um classificador/cross-encoder pequeno com Gemma, em vez de pressupor geração longa.

Métrica principal: falso suporte de afirmação incorreta, além de macro-F1, cobertura e calibração. Revisão jurídica de uma tese é diferente de suporte textual. Um verificador não pode aprovar a peça nem eliminar supervisão humana. **Valor comercial:** controle de qualidade verificável, que pode ser mais defensável do que só preço por token.

### 3. Ranking de evidências e julgados, prioridade inicial

**No Lume:** reranking do Cofre e da Pesquisa. **API:** `/v1/legal/rank`, recebendo consulta e candidatos já autorizados pelo cliente. Produto útil para buscadores e assistentes com acervos próprios.

Anotar relevância sem confundir concordância com pertinência: um precedente contrário pode ser extremamente relevante. Incluir tribunal, data, contexto processual, material integral versus ementa e alteração da norma. Embeddings recuperam candidatos; um reranker é uma tarefa distinta e precisa de avaliação própria.

Comparar ranking híbrido atual, reranker genérico, cross-encoder especialista e julgamento por LLM. Avaliar nDCG@10, Recall@k, referências críticas omitidas e p95 por número/tamanho de candidatos. O orçamento atual do reranker do Cofre é 2 segundos; preserve a ordem original quando a etapa não concluir.

### 4. Embeddings jurídicos, avaliação paralela antes de decidir o treino

**No Lume:** índice semântico do Cofre; **API:** `/v1/embeddings`, com versão imutável, dimensão e prefixes de consulta/documento. Beneficiários potenciais: pesquisa, deduplicação e recuperação interna em todos os produtos.

EmbeddingGemma 2 tem 740M parâmetros no conjunto multimodal e 270M no componente textual. O tutorial oficial permite omitir os encoders de visão/áudio e ajustar com Sentence Transformers. Treino textual completo é candidato viável na A100 de 80 GB, condicionado a comprimento e batch; não é uma medição deste projeto. [Ficha](https://ai.google.dev/gemma/docs/embeddinggemma/model_card_2), [tutorial](https://ai.google.dev/gemma/docs/embeddinggemma/fine-tuning-embeddinggemma-with-sentence-transformers).

Preparar consultas reais autorizadas, positivos revisados e negativos difíceis. Cuidado com falso negativo: duas decisões sobre o mesmo tema podem ser relevantes com posições opostas. Avaliar o embedding base contra alternativas baratas, BM25/híbrido e modelo ajustado. Só treinar se houver ganho reproduzível; tamanho menor por si só não melhora a busca. A [documentação de treinamento](https://www.sbert.net/docs/sentence_transformer/training_overview.html) orienta formatos, losses e avaliação separada.

Trocar pesos exige versão nova e reindexação, mesmo mantendo 768 dimensões. Não reutilizar o mesmo ID para pesos diferentes. A ajuda pública do Lume usa BGE-M3/1024 dimensões separadamente; não substituir esse índice silenciosamente pelo índice do Cofre. Custo da ingestão, reindexação, consultas e armazenamento deve entrar na decisão.

### 5. Planejador de anexos, segunda entrega

**No Lume:** `extraction.annex_plan`; **API:** `/v1/legal/annexes:plan`. Entrada: páginas OCR + petição; saída: classificação, início/fim, primeira menção e nome sugerido. O consumidor executa o recorte após conferir.

Dados: pacotes documentais autorizados com fronteiras anotadas. Avaliar boundary-F1, páginas omitidas/extras, duplicações e cobertura de menções. Começar com texto OCR; visão só se trouxer ganho necessário em formulários ou documentos digitalizados. Economia de preparação/revisão é mais relevante que algumas centenas de tokens de saída.

### 6. Pertinência de precedente para um caso, segunda entrega

**No Lume:** perfil e avaliação jurídica/factual/processual. **API:** `/v1/legal/precedents:assess`. Entregar comparabilidade, relação com tese, cobertura e insuficiência, sem rótulo "chance de vitória".

Dados: perfil autorizado/desidentificado + trecho/julgado + avaliação profissional. Separar adequação de evidência de similaridade. Avaliar concordância por dimensão, erro grave por matéria e desempenho com material incompleto. Treino requer anotadores com conhecimento jurídico; não usar a opinião de um modelo como verdade de referência.

### 7. Triagem e comunicação, segunda entrega

**No Lume:** categoria/prioridade de Gmail e sugestões de resposta; WhatsApp com confirmação. **API:** `/v1/legal/messages:triage` e `/draft-reply`. Útil em intake, atendimento e gestão de escritórios.

Separar classificação barata de geração. Dados precisam distinguir urgência comercial de prazo processual, informação de cliente de fato provado, e mensagem recebida de instrução autorizada. Avaliar recall de urgências, falsos alarmes, preservação de dados e adequação da resposta. Mensagens externas devem respeitar publicidade profissional e identificação de automação aplicável.

### 8. Interpretação de tarefas e parâmetros, segunda entrega

**No Lume:** Agenda, clientes e premissas de cálculos; **API:** `/v1/legal/actions:propose`. Saída tipada, campos ausentes e proposta revisável. Um modelo/classificador pequeno pode bastar; datas explícitas e validações permanecem no código.

Treinar mensagens com referência temporal/fuso e alvos ambíguos. Avaliar intenção e todos os campos, não só intenção. Não conceder poder de gravação ao modelo. Cálculo de prazo processual, calendário de tribunal e centavos não são tarefas de geração probabilística.

### 9. Redação jurídica fundamentada, fase posterior

**No Lume:** `drafting.outline` e `drafting.section`. **API:** `/v1/legal/drafts:compose`, com fatos/evidências e fontes jurídicas fornecidos ou recuperados. Consumidores potenciais: peças, contratos e pareceres.

Gemma 4 12B é candidato inicial de redação; 31B QLoRA é alternativa na A100 se o ganho justificar custo. Suporte de fine-tuning está documentado pelo [Unsloth](https://unsloth.ai/docs/models/gemma-4/train). O experimento deve comparar estilo, completude, fidelidade factual e omissões críticas com APIs generalistas baratas e maiores. A capacidade máxima de contexto não é configuração gratuita de treino.

O treino ensina formato, processo e fidelidade; legislação/jurisprudência atualizada deve vir de fontes versionadas no momento da resposta. Revisão humana integral permanece necessária. Não prometer elaboração autônoma, aprovação jurídica ou resultado processual.

### 10. Guarda contra injeção, complementar

**No Lume:** `classification.injection_guard`; **API:** `/v1/security/content:classify`. Beneficia leitura de autos, web e e-mails, mas é também um mercado genérico com concorrência própria.

Dataset adversarial em pt-BR, incluindo instrução legítima citada no documento versus tentativa de tomar controle. Medir escape e falso bloqueio. O classificador é uma camada adicional: autorização, isolamento, limites de ferramentas e confirmação continuam no servidor.

### 11. Modelos futuros que exigem prova específica

Extração de cláusulas e obrigações contratuais, classificação de publicações judiciais, anonimização assistida e elementos figurativos de marcas são extensões possíveis. Marcas já têm tarefa de visão no código, mas não possuem comparação de custo multimodal confiável nesta pesquisa. Anonimização precisa de medição de reidentificação e revisão; mascarar CPF não torna um processo anônimo. Transcrição deve ser comparada com serviços ASR especializados antes de treinar um LLM multimodal. Não lançar esses produtos só para completar um catálogo.

## Dados e avaliação antes de treinamento

1. Criar registro de proveniência por amostra: fonte, autorização/licença, finalidade, titularidade, restrições, anonimização, prazo e dataset/version/hash. Corpus público não significa licença de treino comercial. Ver [normas](normas.md).
2. Separar produto de inferência do produto de treino: os dados que um comprador envia para executar uma tarefa não entram no modelo compartilhado por padrão. Adaptadores privados ficam separados por cliente, com autorização própria e sem avaliação cruzada que revele dados.
3. Contratar rubrica e revisão independente por profissionais. Preservar divergência de anotadores e adjudicação. Logs/correções do Lume só viram dados de treino quando a finalidade estiver validada; clique em "confirmado" não é licença de dados.
4. Dividir por processo, cliente, versão documental, template e tempo. Deduplicar antes do split. Reservar tribunais/escritórios e datas não vistos. Não espalhar páginas do mesmo processo entre treino e teste.
5. Fazer curva de aprendizado, por exemplo 500, 2.000 e 10.000 exemplos autorizados, como desenho experimental editável, não mínimo garantido. Incluir casos difíceis, insuficientes e fora de domínio; quantidade sem diversidade não resolve generalização.
6. Medir qualidade jurídica, qualidade factual, custo total, latência e privacidade separadamente. Reportar intervalo de confiança e abstention/coverage, não apenas um placar agregado. LLM-as-judge serve para triagem; decisões críticas exigem rubrica humana.

A [avaliação TypeSafe registrada](../typesafe-implementacao.md) usou 60 consultas RAG, 120 unidades documentais e 80 mensagens sintéticas de Agenda. Seus próprios limites incluem templates repetidos, ausência de revisão humana independente e avaliação de intenção, não de todo o payload. Esses números comprovam uma integração controlada, não desempenho comercial generalizável.

Exemplo de gate proposto para suporte factual: zero falsos suportes em 1.000 negativos críticos não prova risco zero. Pela aproximação da regra de três, o limite superior de 95% ainda seria cerca de 0,3%; teste por área e gravidade continua necessário. Esse cálculo é uma ilustração estatística, não um requisito regulatório nem resultado obtido.

## Experimento na A100 de 80 GB

O ambiente permite comparar adaptadores Gemma e ajuste textual de EmbeddingGemma 2, um experimento por vez. Registrar versões de CUDA/Torch/Transformers/Unsloth/Sentence Transformers, checkpoint, tokenizador, template, seed, contexto, precision e hiperparâmetros. Começar com 2K–4K tokens e batch pequeno, medir VRAM de pico em forward/backward/optimizer, e só aumentar após medição. Rank e learning rate são parâmetros de busca, não escolhas finais deste relatório.

Salvar checkpoints fora do disco efêmero e ensaiar retomada. A duração e a disponibilidade de GPU do Colab variam; sua [FAQ](https://research.google.com/colaboratory/faq.html) explica limites e compute units. A100 disponível para treino não significa GPU gratuita/estável para servir clientes. Medir custo efetivo dos experimentos, inclusive repetições, e não estimar hora de A100 a partir de uma tarifa não publicada.

Não inserir processos sigilosos no assistente generativo do notebook. Treinar um script na GPU e enviar conteúdo às funcionalidades assistivas do Colab são fluxos diferentes, com termos diferentes. Ver [pesquisa de serving/termos](precos-serving.md).

## Do checkpoint à implementação

**Pacote comercial versionado:** checkpoint/adapter, base exata, licença, tokenizer/template, schema, limites, métricas por matéria, dataset card, model card, riscos, abstention policy, fingerprint e plano de rollback. Quantização e merge exigem reavaliação do artefato exportado.

**No Lume:** preservar resolução/fixação por tarefa e `ai_usage`; adicionar transporte Fireworks/gateway compatível ao contrato de chat/JSON/tools. Hoje OpenAI usa Responses e outros provedores usam protocolos próprios, portanto mudar apenas base URL pode ser incompatível. `typesafe/client.ts` requer adaptador de decisões para conservar choice/score, shadow, orçamento, timeout, circuito, fonte e versão. Embeddings precisam de outro adaptador e nova geração de índice.

**API B2B proposta:** autenticação por organização, escopo documental, schema estrito, rate limit, idempotência para jobs, versão fixada pelo comprador, receipt/request ID, dados de uso sem conteúdo bruto por padrão e endpoints assíncronos para autos longos. Dados e pesos privados não podem misturar tenants. O modelo não decide acesso nem assume identidade do escritório.

**Rollout:** avaliação offline → shadow em conteúdo autorizado → revisão humana de amostra e erros graves → canário delimitado → expansão por tarefa. Fallback precisa de destino autorizado, orçamento e regras de transferência; não trocar de provedor silenciosamente. Emitir `insufficient_evidence`, erro ou encaminhamento humano quando o contrato não puder ser cumprido. Uma seleção humana não substitui validações do servidor.

**Serving:** suporte depende de arquitetura, variante e artefato. A [pesquisa Fireworks](precos-serving.md) distingue os checkpoints com suporte confirmado, modelos próprios, multi-LoRA e cobrança dedicada. Embeddings podem precisar de endpoint separado em Sentence Transformers ou engine homologada. Confirmar pesos/dimensão/modalidades e rodar o modelo exportado antes de assinar SLA. Nenhuma taxa de throughput ou disponibilidade foi medida nesta análise.

## Sequência comercial e critérios de continuidade

| Etapa proposta | Entrega | Decisão para avançar |
| --- | --- | --- |
| Diagnóstico e corpus | Logs agregados autorizados do Lume, rubricas, direitos e baseline barato | Existe erro recorrente de negócio que regras/RAG/prompts não resolvem satisfatoriamente? |
| Dois pilotos | Extração factual e verificador; ranking como alternativa se houver labels de relevância | Melhora independente em qualidade ou custo por tarefa aceita, sem piorar erro grave? |
| Cliente de design | Lume mais uma empresa externa, endpoint específico e piloto delimitado | Integração real, cobertura, preço aceito e responsabilidade contratual verificáveis? |
| Catálogo inicial | Três ou quatro funções estáveis, não dezenas de nomes | Demanda recorrente, suporte sustentável, volume e margem medidos? |
| Escala | Multi-LoRA/pool ou dedicated sob contrato, adapters privados opcionais | Capacidade p95 e custo total comprovados com carga real e governança? |

Como hipótese de planejamento, 8–12 semanas podem organizar esses experimentos com dados e revisores disponíveis. Não é estimativa contratual: ausência de corpus autorizado ou integração de serving pode ampliar muito esse prazo.

Venda sugerida: taxa de implantação/eval + mínimo mensal + consumo por unidade clara, com modalidade privada sob orçamento. Embeddings devem incluir reindexação; ranking deve limitar candidatos/tokens; extração deve cobrar páginas/trechos ou jobs definidos; redação deve limitar contexto e incluir revisão do comprador. O painel financeiro calcula cenários, não disposição a pagar nem receita provável.

## O que não deve ser vendido como competência do modelo

Autorização de acesso, cálculo financeiro, contagem de prazo processual sem motor validado, assinatura, protocolo, pagamento, validade de intimação e garantia de êxito. Essas competências exigem código, fontes oficiais, integrações e/ou decisão profissional. Consulta genérica a leis não mantém automaticamente um checkpoint atualizado.

Leia também [concorrentes](concorrentes.md), [normas](normas.md), [preços e serving](precos-serving.md) e [método financeiro](economia.md).
