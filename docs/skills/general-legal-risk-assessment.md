---
id: general-legal-risk-assessment
label: Avaliação geral de risco jurídico
description: Avalie uma transação, disputa, questão de conformidade, decisão operacional ou caso jurídico por meio de um registro de riscos estruturado que cubra gatilho, fonte de autoridade, fatos, probabilidade, impacto, controles, incerteza, opções, risco residual e escalonamento. Use quando o pedido for mais amplo do que uma única funcionalidade de produto.
---

# Avaliação geral de risco jurídico

Avalie os poucos riscos jurídicos capazes de mudar uma decisão. Mantenha distintos a exposição jurídica, a incerteza fática, a preferência comercial e o custo operacional.

## Limites do ambiente da Justisia

1. Use apenas o caso em contexto, o Cofre e os recursos expostos a esta sessão. Leia apenas o que a tarefa exigir, mantenha as fontes distinguíveis e escreva em outro caso somente quando a pessoa pedir expressamente esse destino. Trate fontes externas conectadas como somente leitura, salvo se a pessoa autorizar expressamente uma ação de escrita suportada.
2. Verifique o direito somente por meio das ferramentas de pesquisa autorizadas da jurisdição ativa (Brasil). Mantenha em aberto as proposições jurídicas sem fundamento.
3. Preserve as classificações de risco e as aprovações existentes, com sua fonte e data; não as substitua silenciosamente.
4. Redija um relatório formal somente quando for pedido e somente em um documento da Justisia (`k5_artifacts_draft` para texto, `k5_artifacts_page` para conteúdo tabular ou visual) ou no Cofre, conforme as regras de acesso da Justisia.

## Fluxo de trabalho

### 1. Defina os limites da decisão

Indique a ação proposta, as alternativas, a jurisdição, a data, as partes afetadas, os fatos relevantes, o responsável pela decisão, se conhecido, e o que está fora do escopo.

### 2. Monte a tabela de provas

Separe material verificado, declarações da pessoa, premissas, pontos desconhecidos e controles atuais. Explique quais premissas poderiam reverter o resultado.

### 3. Analise os riscos relevantes para a decisão

Para cada risco, registre:

- o cenário de gatilho concreto e a parte afetada;
- a base fática e probatória;
- o fundamento jurídico verificado, o nível de autoridade e os limites de cobertura;
- a probabilidade e o impacto com motivos, sem falsa precisão;
- os controles existentes e a prova de que funcionam;
- a lacuna remanescente e o risco residual;
- o responsável, a aprovação ou a situação de escalonamento, somente quando houver prova.

### 4. Compare as opções

Apresente ao menos duas opções executáveis quando for pedida uma decisão. Descreva como cada uma altera a exposição, a incerteza, os controles, o prazo ou a reversibilidade, sem inventar custo ou fonte de autoridade.

### 5. Recomende dentro do que as provas permitem

Indique a opção sustentada, as condições exigidas, o risco residual, o responsável pela aceitação, se conhecido, e os fatos que devem levar a uma reavaliação. A escolha final cabe a quem tem competência para decidir.

## Saída

```markdown
# Avaliação de risco jurídico de [caso / decisão]

## Sumário executivo
- Recomendação: [opção ou não foi possível determinar]
- Riscos prioritários: [até cinco]
- Condições: [fatos, controles ou aprovações exigidos]

## Escopo, jurisdição e provas
[limites e tabela de provas]

## Registro de riscos
| Risco | Gatilho e fundamento | Probabilidade | Impacto | Controles | Risco residual / lacuna |

## Opções
| Opção | Ação | Mudança no risco | Pré-condições | Responsável pela decisão |

## Recomendação e escalonamento
[trade-offs, risco residual, responsável, gatilhos de reavaliação]

## Fontes e itens não resolvidos
[fontes verificadas e lacunas]
```

## Salvaguardas

- Não faça o inventário de riscos hipotéticos remotos que não possam mudar a decisão.
- Não invente fatos, controles, apetite a risco, aprovações, responsáveis ou fontes de autoridade.
- Não equipare permissão legal a recomendação de seguir em frente.
- Não tome pela pessoa a decisão final de aceitação de risco.
