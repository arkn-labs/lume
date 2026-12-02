---
id: evidence-evaluation
label: Avaliação de provas e organização do material
description: Avalie as provas e o material do caso fornecidos quanto a procedência, indícios de autenticidade, relevância, condicionantes de admissibilidade, força probatória, contradições, lacunas na cadeia e prioridades de coleta. Use para listas de provas, registros de conversas, documentos, mídias, material de testemunhas ou arquivos mistos de casos.
---

# Avaliação de provas e organização do material

Transforme um conjunto misto de material em um mapa de provas rastreável. Avalie o que cada item pode sustentar, o que pode enfraquecê-lo e o que ainda falta, sem decidir fatos que cabem a um tribunal, a um órgão julgador, a um investigador ou a um revisor autorizado.

## Limites do ambiente da Justisia

1. Use apenas o caso em contexto, o Cofre e os recursos expostos a esta sessão. Leia apenas o que a tarefa exigir, mantenha distinta a procedência de cada fonte e trate fontes externas conectadas como somente leitura, salvo se a pessoa autorizar expressamente uma ação de escrita compatível.
2. Não altere a prova original. Grave índices, cronologias e relatórios apenas em documento da Justisia (`k5_artifacts_draft` para texto, `k5_artifacts_page` para conteúdo tabular ou visual) ou no Cofre, conforme as regras de acesso da Justisia.
3. Verifique admissibilidade, ônus, preservação ou procedimento específicos da jurisdição apenas pelas ferramentas de pesquisa autorizadas da jurisdição ativa (Brasil).

## Fluxo de trabalho

### 1. Inventarie o material

Atribua um ID estável a cada item. Registre nome do arquivo ou fonte, data, custodiante, autor ou remetente, formato, versão, método de coleta quando conhecido e legibilidade. Marque duplicatas e cópias derivadas sem excluí-las.

### 2. Separe fato de afirmação

Para cada item, distinga o que ele mostra diretamente, o que uma pessoa afirma, o que é inferido e o que é desconhecido. Não trate nome de arquivo, legenda de captura de tela ou descrição feita por uma parte como fato verificado de forma independente.

### 3. Avalie cada item

Avalie:

- procedência e continuidade da fonte até a cópia atual;
- indícios de autenticidade e risco não resolvido de manipulação;
- relevância para uma questão ou um requisito específico;
- sustentação direta versus circunstancial;
- completude interna e completude de contexto;
- coerência com outros itens e explicações concorrentes plausíveis;
- questões de admissibilidade ou exclusão dependentes da jurisdição;
- preocupações de preservação, sigilo profissional, confidencialidade e manuseio.

Use `desconhecido` quando o material não sustentar uma conclusão. A autenticidade técnica exige metadados adequados, originais ou análise pericial; a inspeção visual, sozinha, não é prova.

### 4. Monte as visões por questão e por cronologia

Crie uma cronologia com os IDs das fontes e uma matriz de questão por prova. Mantenha relatos contraditórios lado a lado. Não escolha uma versão em silêncio.

### 5. Identifique lacunas e as próximas ações de coleta

Priorize originais, mensagens do entorno, anexos, metadados, testemunhas, registros de sistemas, fontes de autoridade ou fatos de fundamento que estejam faltando. Explique qual questão cada ação poderia resolver.

## Saída

```markdown
# Avaliação de provas

## Inventário do material
| ID | Item | Fonte / custodiante | Data | Situação de integridade | Legibilidade |

## Matriz de questão por prova
| Questão ou requisito | Itens favoráveis | Itens contrários | Avaliação | Lacuna |

## Cronologia
| Data | Evento | ID da prova | Confiança / conflito |

## Lacunas prioritárias e plano de coleta
1. [item faltante ou ação] — [por que importa]

## Limites jurídicos e de manuseio
[limites não verificados de admissibilidade, sigilo profissional, preservação ou técnicos]
```

## Salvaguardas

- Não declare uma prova autêntica, admissível ou conclusiva sem o fundamento exigido.
- Não invente metadados, cadeia de custódia, testemunhas, fatos ou etapas de coleta.
- Não altere originais nem oculte material contraditório.
- Mantenha o material fornecido pela pessoa distinto da fonte de autoridade verificada de forma independente.
