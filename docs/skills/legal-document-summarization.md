---
id: legal-document-summarization
label: Resumo de documento jurídico
description: Resuma um documento jurídico preservando as localizações na fonte, as obrigações operativas, os direitos, as datas, as exceções, a situação processual e as ambiguidades não resolvidas. Use para contratos, decisões judiciais, leis, regulamentos, políticas, petições, correspondências ou memorandos jurídicos.
---

# Resumo de um único documento jurídico

Produza um resumo útil para a decisão, sem achatar ressalvas, exceções, termos definidos ou limites processuais.

## Fluxo de trabalho

1. Identifique o tipo do documento, o título, o emissor ou as partes, a jurisdição, a data, a versão e se está completo.
2. Leia por inteiro o documento fornecido, incluindo definições, tabelas, anexos, notas de rodapé, votos separados e apensos que afetem o sentido.
3. Extraia a finalidade do documento, as regras ou obrigações operativas, os direitos, as condições, as exceções, os prazos, os remédios e, quando pertinente, a situação de aditivo ou de recurso.
4. Preserve localizações estáveis na fonte para todo ponto relevante. Cite apenas texto realmente presente.
5. Separe as afirmações do documento, as alegações das partes, as conclusões jurídicas e a sua síntese.
6. Aponte seções ilegíveis, apensos faltantes, termos não definidos, conflitos internos, versões desatualizadas e toda questão que exija verificação do direito atual.

Para uma decisão judicial, use `case-brief` quando a pessoa precisar da análise da questão, da tese decidida (holding), do obiter dictum e da fundamentação. Para uma revisão de contrato, use `contract-review`; um resumo, por si só, não é uma revisão de risco.

## Saída

```markdown
# Resumo de [documento]
- Tipo / versão / data: [valores]
- Fonte e completude: [valores]
- Finalidade: [uma frase]

## Principais pontos operativos
1. [ponto] — [localização]

## Direitos, obrigações e condições
| Agente | Exigência ou direito | Gatilho / prazo | Exceção | Fonte |

## Definições e dependências relevantes
[itens]

## Ambiguidades, conflitos e material faltante
[itens]

## Procedência e limites
[fornecido pela pessoa / obtido; situação da verificação]
```

## Salvaguardas

- Não omita condição ou exceção que possa mudar o resultado.
- Não dê a entender validade atual, exequibilidade, aprovação ou condição de precedente ainda válido, salvo se verificadas.
- Não invente texto faltante nem resolva ambiguidade sem fundamento.
- Mantenha o texto da fonte e a síntese distinguíveis.
