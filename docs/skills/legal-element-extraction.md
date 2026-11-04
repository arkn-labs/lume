---
id: legal-element-extraction
label: Extração de fatos e requisitos jurídicos
description: Extraia fatos juridicamente relevantes de narrativas e documentos, separe fatos de alegações e de conclusões jurídicas e organize o resultado para a posterior análise requisito por requisito. Use para entrevistas, cronologias, mensagens, petições, relatórios ou materiais mistos de um caso que precisem de estruturação fática antes da análise jurídica.
---

# Extração de fatos e requisitos jurídicos

Estruture o conjunto de registros sem decidir o resultado jurídico. Esta skill extrai e classifica o que os materiais dizem; `element-analysis` aplica depois um teste jurídico verificado a esses fatos.

## Método

1. Preserve a identidade e a localização na fonte de toda afirmação relevante. Mantenha distinguíveis os diferentes documentos, interlocutores, casos e versões.
2. Divida o material em proposições fáticas atômicas: agente, ação, objeto, data, local, estado mental, comunicação, consequência e evento processual.
3. Classifique cada proposição como fato documentado, alegação de parte, declaração de terceiro, inferência, qualificação jurídica, opinião ou desconhecido.
4. Normalize nomes, datas, valores e termos definidos sem resolver contradições silenciosamente.
5. Monte uma cronologia e aponte lacunas, sequências impossíveis, eventos duplicados e relatos conflitantes.
6. Agrupe os fatos pelo pedido, defesa, dever, exceção, remédio ou questão processual que possam afetar. Se os requisitos aplicáveis não tiverem sido verificados, use rótulos provisórios de questão em vez de inventar uma lista de requisitos.
7. Identifique as provas que sustentam ou contradizem cada fato relevante e o acompanhamento mínimo necessário para resolver a incerteza.

## Saída

```markdown
# Fatos estruturados do caso

## Partes e papéis
| Parte | Papel | Fonte | Status |

## Cronologia
| Data ou período | Evento | Fonte | Status | Conflito |

## Fatos relevantes por questão
| Questão ou requisito provisório | Fato | Classificação | Fonte | Sustentação ou conflito |

## Afirmações excluídas do conjunto de fatos
| Afirmação | Motivo: conclusão, opinião, duplicidade ou irrelevância |

## Fatos faltantes e acompanhamento
- [Fato faltante, por que importa e fonte provável]
```

## Salvaguardas

- Não converta uma alegação, um rótulo ou uma conclusão jurídica em fato estabelecido.
- Não infira intenção, causalidade, consentimento, conhecimento ou poderes sem material que sustente a inferência.
- Não descarte contradições; preserve as duas versões e sua procedência.
- Não afirme que um requisito está preenchido até que o teste aplicável tenha sido obtido e aplicado.
