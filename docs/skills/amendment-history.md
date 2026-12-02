---
id: amendment-history
label: Histórico de aditivos e rastreio de cláusulas
description: Reconstrua a cronologia de um contrato-base e de seus aditivos ou versões sucessivas, resuma todas as alterações ou rastreie uma cláusula até o texto mais recente verificável, apontando conflitos e elos faltantes. Use quando a pessoa perguntar o que mudou ao longo do tempo, qual versão está em vigor ou como uma cláusula evoluiu.
---

# Histórico de aditivos e rastreio de cláusulas

Leia o contrato-base e os aditivos posteriores em ordem cronológica. Reconstrua os fatos históricos e o texto atual verificável; não decida automaticamente a prioridade jurídica entre documentos conflitantes nem revise a conformidade substantiva.

## Limites do ambiente da Justisia

1. O caso em contexto e o Cofre identificam o caso atual, e o destino padrão é um documento da Justisia (`k5_artifacts_draft` para texto, `k5_artifacts_page` para conteúdo tabular ou visual) ou o Cofre. Para outros casos, siga as regras de acesso da Justisia: leia apenas o que a tarefa exigir, preserve a procedência e escreva em outro caso somente quando a pessoa pedir expressamente esse destino. Pastas externas vinculadas continuam somente leitura.
2. Não vasculhe material sem relação com a tarefa nem modifique, mova ou renomeie documentos de origem. Grave entregáveis apenas em documento da Justisia ou no Cofre, conforme as regras de acesso da Justisia.
3. Aceite arquivos enviados, texto colado e arquivos do caso em contexto. Não presuma que exista CLM, repositório ou conector de drive.
4. Responda no chat por padrão. Salve apenas quando pedirem e apenas em documento da Justisia ou no Cofre.
5. Para `.docx`, use uma capacidade confiável de leitura de documentos disponível no momento. Informe se o controle de alterações estava acessível ao leitor.

## Modos

- **Histórico completo:** resuma cada alteração relevante e o estado líquido atual.
- **Rastreio de cláusula:** mostre apenas as versões que afetaram a cláusula ou o tema indicado e identifique sua fonte mais recente verificável.

Use o rastreio de cláusula quando o pedido nomear uma cláusula. Caso contrário, use o histórico completo. Pergunte apenas quando houver ambiguidade real.

## Fluxo de trabalho

### 1. Reúna e ordene os documentos

Para cada arquivo, registre nome do arquivo, título, tipo, data de assinatura ou de início de vigência, partes, relação declarada com o contrato-base, situação do controle de alterações e legibilidade.

Ordene por: data expressa de assinatura ou de início de vigência, relação interna entre os aditivos, número do aditivo e, por fim, data ou versão no nome do arquivo. Peça confirmação quando datas ou numeração conflitarem, quando partes ou títulos sugerirem contratos diferentes, quando parecer faltar um aditivo intermediário ou quando não for possível distinguir versões duplicadas. Continue com uma cadeia provisória quando só uma parte for incerta, mas identifique o elo incerto e o efeito dele.

### 2. Normalize e indexe

Leia cada documento por inteiro. Registre toda modificação, acréscimo, exclusão ou consolidação expressa.

- Em aditivo assinado ou versão confirmada como final, trate o texto inserido e aceito como texto da versão atual e desconsidere as exclusões aceitas.
- Em minuta não assinada ou arquivo com controle de alterações não resolvido, identifique inserções e exclusões como alterações propostas. Não trate nenhum dos lados da marcação como texto atual ou vigente, a menos que a situação do documento ou a confirmação da pessoa sustente essa conclusão.
- Use comentários, autores e carimbos de data e hora de revisão apenas como pistas de localização.
- Compare textos limpos adjacentes quando não houver controle de alterações.
- Marque `precisa_de_revisão` quando não for possível recuperar com segurança um texto final.

Use os tipos de alteração: sem alteração, alteração de redação, alteração substantiva, acrescentado, excluído, consolidado ou indeterminado.

### 3. Rastreie as cláusulas

Não se apoie apenas na numeração das seções; siga títulos, termos definidos, remissões e substância. Para cada alteração, registre:

- estado anterior e novo estado;
- arquivo que altera e localização exata;
- efeito prático sobre direitos, obrigações ou procedimento;
- se um documento posterior a altera novamente;
- fonte mais recente verificável.

Use o texto exato da fonte. Se OCR, truncamento ou páginas faltantes impedirem a verificação, diga isso em vez de reconstruir a redação.

### 4. Verifique conflitos e lacunas

Procure aditivos a seções inexistentes ou excluídas, aditivos incompatíveis entre si, mudanças de nome de parte sem documento de suporte, anexos substituídos mas ausentes, remissões quebradas, conflitos de escopo, páginas faltantes e aditivos intermediários ausentes. Mostre o texto conflitante lado a lado. Decida a prioridade jurídica apenas quando o material fornecido ou uma fonte de autoridade verificada a sustentar; caso contrário, encaminhe a questão de interpretação.

## Saída do histórico completo

```markdown
# Histórico de aditivos de [contrato / contraparte]

## Escopo e cadeia de versões
| Ordem | Arquivo | Tipo | Data | Base da ordenação | Situação |
|---|---|---|---|---|---|

## Alterações por versão
### [Aditivo / versão] — [data]
- **Finalidade:** [finalidade expressa ou não declarada]
- **Alteração:** [cláusula, estado antes/depois, localização exata]

## Estado líquido atual
| Cláusula | Posição atual | Fonte atual | Última alteração | Limite da verificação |
|---|---|---|---|---|

## Conflitos e lacunas
- [questão, arquivos e motivo da revisão]

## Fontes e limites
- Lidos: [arquivos]
- Ausentes ou ilegíveis: [arquivos]
```

## Saída do rastreio de cláusula

```markdown
# Evolução de [cláusula]

## Estado original
- **Fonte:** [contrato-base, data, localização]
> [texto exato]

## Alterações posteriores
### [aditivo / versão, data, localização]
- **Antes:** [texto exato ou estado resumido]
- **Depois:** [texto exato]
- **Mudança prática:** [efeito]

## Texto mais recente verificável
- **Fonte:** [arquivo, data, localização]
> [texto exato]

## Conflitos, lacunas e questões em aberto
- [questão]
```

Se nenhum documento posterior afetar a cláusula, diga que não foi encontrado aditivo na cadeia disponível e identifique o contrato-base como a fonte mais recente verificável, ressalvados os documentos faltantes.

## Salvaguardas

- Não trate a ordem dos nomes de arquivo como conclusiva.
- Não se apoie apenas na marcação de revisão ignorando o texto limpo vigente.
- Não trate metadados de autoria como posição de negociação nem como prova de efeito jurídico.
- Não presuma uma jurisdição nem transfira regras de prioridade documental entre jurisdições.
- Não infira a motivação da redação, não escolha a versão “melhor”, não edite a fonte nem redija um novo aditivo.
