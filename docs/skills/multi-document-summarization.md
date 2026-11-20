---
id: multi-document-summarization
label: Síntese de múltiplos documentos jurídicos
description: Sintetiza vários documentos jurídicos em cronologia rastreável à fonte, mapa de questões, matriz de obrigações, histórico de versões e registro de contradições, sem fundir fontes distintas em fatos falsos. Use para arquivos de casos, pacotes contratuais, registros de investigação ou coletâneas de pesquisa.
---

# Síntese de múltiplos documentos jurídicos

Construa uma visão coerente, preservando a origem de cada afirmação e os pontos em que as fontes divergem.

## Fluxo de trabalho

### 1. Faça o inventário antes da síntese

Registre, para cada documento, identificador, título, tipo, autor ou emissor, data, versão, relação com os demais, jurisdição, completude e legibilidade. Identifique duplicatas, versões superadas, aditivos e documentos incorporados.

### 2. Defina a pergunta da síntese

Confirme se a pessoa precisa de cronologia, obrigações, questões, estágio da transação, situação do litígio, comparação de fontes de autoridade ou outra visão. Não resuma todas as páginas quando bastar uma síntese voltada à decisão.

### 3. Extraia com procedência

Crie notas vinculadas à fonte para fatos relevantes, alegações, regras, obrigações, datas, decisões e ações em aberto. Mantenha separados as declarações da pessoa, o texto dos documentos e as fontes de autoridade verificadas de forma independente.

### 4. Concilie sem inventar

Agrupe os pontos consistentes, mas mantenha lado a lado datas, valores, versões, posições ou conclusões jurídicas conflitantes. Aplique regra de ordem de precedência ou de substituição apenas quando uma fonte a estabelecer.

### 5. Produza visões para a decisão

Escolha as visões úteis: cronologia, matriz de questões, tabela de obrigações por parte, histórico de aditivos, mapa de provas ou hierarquia de fontes de autoridade. Anexe os identificadores e as localizações das fontes a toda conclusão relevante.

## Saída

```markdown
# Síntese de múltiplos documentos

## Escopo e inventário de fontes
| ID | Documento | Data / versão | Papel | Completude |

## Síntese executiva
[panorama atual relevante para a decisão]

## Cronologia
| Data | Evento ou mudança | Fonte | Conflito / confiança |

## Matriz de questões ou de obrigações
| Tema | Posição atual | Fonte | Dependência / lacuna |

## Contradições e dúvidas de versão
| Tema | Fonte A | Fonte B | Situação da resolução |

## Material ausente e próximas verificações
[itens]
```

## Salvaguardas

- Não emende textos de documentos diferentes em uma citação falsa.
- Não escolha silenciosamente uma das fontes conflitantes como verdadeira.
- Não trate uma data posterior como prova de que um documento substitui juridicamente outro.
- Não perca os identificadores das fontes ao condensar o resultado.
