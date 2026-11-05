---
id: legal-docx-revisor
label: Revisor de Word com controle de alterações
description: Adiciona alterações rastreadas e comentários a um documento Word existente, preservando a formatação original. Use quando um DOCX existente precisar de revisão, redline ou comentários
---

# Ferramenta de controle de alterações em DOCX

O arquivo é indicado por `documentId` (Cofre) ou `attachmentId` (anexo da conversa), e cada alteração usa em `key` o `id` que `k5_docx_read` devolve. Os demais argumentos vêm do esquema de cada ferramenta. O resultado sempre vira novo arquivo no Cofre, de onde a revisão continua.

> Proibido abrir .docx com read / cat. Para ler docx, use apenas `k5_docx_read`.

Todas as operações são executadas pelas ferramentas MCP do servidor legal-dxe, que chamam o motor DXE na nuvem; nenhum motor é instalado localmente.

## Autenticação e transferência de arquivos

O servidor do Tensor Jud guarda a credencial e transfere o arquivo. O modelo nunca manipula tokens nem endereços de serviço. Se o canal estiver indisponível, relate o erro com honestidade e não tente contorná-lo.

## `k5_docx_read` — ler o texto integral

`k5_docx_read` com o arquivo (ex.: contrato.docx).

- Devolve a visão DXE, com uma key em cada parágrafo. Localização e alteração devem usar a key.
- O hash da leitura (`doc_hash`) é guardado e conferido no save, para detectar se o arquivo foi alterado depois da leitura.
- Cabeçalho e rodapé: `--part header:rIdN` / `--part footer:rIdN` vira o argumento part; o rId vem de `k5_docx_inspect` com `--what headers_footers`. Se o documento não tiver cabeçalho ou rodapé, chame antes `k5_docx_ensure_part`.
- Texto das notas de rodapé e notas de fim: `--part footnotes` / `--part endnotes`; os parágrafos trazem o atributo de vínculo `note="N"`.
- Folha de estilos: `--part styles`; as linhas `<style id="…">` trazem `attr` e `para-attr`. Antes de alterar a definição de um estilo ou criar um estilo novo, é obrigatório lê-la para obter o styleId.

## `k5_docx_save` — aplicar edits.json

`k5_docx_save` com o arquivo, as edits de edits.json, `author` com o nome indicado pela pessoa e o destino no Cofre.

- edits.json é o único arquivo de trabalho: um array de nível superior, em que cada edit expressa uma alteração lógica. Proibido criar um comments.json à parte.
- Depois de um save bem-sucedido, edits.json é mantido por padrão. Se notar alguma omissão, altere o mesmo arquivo e refaça validate → save. Só use `--clean-edits` para limpá-lo depois de confirmada a entrega.
- `protocol: 2`, `author` e `expect_hash` são montados automaticamente na chamada; proibido escrevê-los em edits.json.
- `author` é obrigatório: o nome do autor das alterações e dos comentários é sempre o indicado pela pessoa (em geral, o nome do próprio advogado ou da pessoa); se a pessoa não tiver indicado, pergunte antes de executar. É proibido usar "assistente jurídico" ou qualquer outro nome de assistente: o arquivo entregue não pode expor nenhum vestígio de trabalho feito por IA.
- Um save vale inteiro ou não vale nada: se qualquer edit falhar, o arquivo de saída não é gerado, e o erro traz o índice edit[N], com N a partir de 0.
- Anonimização não pode chamar save; deve usar sanitize.
- Fluxo: envio do docx → o motor aplica as edits em ordem → gera o docx com alterações e comentários → salva como novo arquivo no Cofre.

Uma de cinco ações: replace / insert / delete / comment / format.

```json
[
  {"action": "replace", "key": "P5", "old_string": "Contratada", "new_string": "Terceira parte", "comment": "Uniformiza a denominação da parte no contrato"},
  {"action": "replace", "key": "P36", "old_string": "dois anos", "new_string": "três anos"},
  {"action": "delete", "key": "P50", "old_string": "frase sem efeito"},
  {"action": "delete", "key": "P51", "target": "paragraph"},
  {"action": "replace", "key": "P43", "old_string": "texto integral do parágrafo, copiado literalmente", "new_string": "texto novo que substitui o parágrafo inteiro"},
  {"action": "insert", "key": "P9", "anchor": "aceite", "position": "before", "text": "por escrito"},
  {"action": "insert", "key": "P43", "target": "paragraph", "text": "3.2 Conteúdo da nova cláusula", "comment": "Inclui o prazo de aceite"},
  {"action": "comment", "key": "P43", "text": "Marca uma expressão", "start_text": "o fiador responde", "end_text": "o fiador responde"},
  {"action": "comment", "key": "P43", "text": "Marca um trecho contínuo entre frases do mesmo parágrafo", "start_text": "o fiador responde", "end_text": "solidariamente"},
  {"action": "comment", "key": "P20", "text": "Comentário entre parágrafos", "end_key": "P24"},
  {"action": "comment", "key": "P12", "text": "Idem, aplica-se aqui também", "reply_to": "@0"},
  {"action": "replace", "key": "P36", "old_string": "R$ 200.000,00", "new_string": "R$ 300.000,00", "attrs": {"b": "true"}, "comment": "Ajuste de preço, novo valor em negrito"},
  {"action": "insert", "key": "P43", "target": "paragraph", "text": "3.3 O padrão de entrega é a amostra lacrada", "attrs": {"b": "true"}},
  {"action": "format", "key": "P43", "old_string": "o fiador responde solidariamente", "attrs": {"b": "true", "color": "#C00000"}},
  {"action": "format", "key": "P51", "target": "paragraph", "attrs": {"line-spacing": "360", "ind-left": "480"}}
]
```

### Ações e campos

| Ação | Obrigatório | Opcional | Semântica |
|---|---|---|---|
| replace | key + old_string + new_string; com target=table / row, usa rows / cells | comment, attrs, link, bookmark, footnote, endnote | Substituição de texto; target=table / row substitui a tabela ou a linha inteira, e o motor expande em duas alterações, insert + delete. Troca do parágrafo inteiro no nível text: old_string copia literalmente todo o texto original, e o motor corta o prefixo e o sufixo comuns que não mudaram |
| insert | key + text; alvos estruturais usam cells / rows; com field / image, text é opcional | target, anchor, position, comment, attrs, cells, rows, style, link, bookmark, footnote, endnote, field, image | Insere texto novo ou parágrafo novo |
| delete | key; com target=text, também old_string | target, comment | Exclui o texto indicado; target=paragraph exclui o parágrafo inteiro. Proibido levar attrs |
| comment | key + text | start_text, end_text, end_key, reply_to | Só comentário, sem alterar o texto. Proibido levar attrs |
| format | key + attrs; com target=text, também old_string | target | Altera só a formatação, sem mexer no texto, e gera alteração de formatação do Word |

Descrição dos campos:

- `key`: número do parágrafo P5, T2, S1; parágrafos dentro de tabela também têm número P. Obrigatório em toda edit; sem key, é rejeitada na hora.
- `part`: opcional, padrão `document`. Cabeçalho e rodapé usam `header:rIdN` / `footer:rIdN`; texto de nota de rodapé e nota de fim usa `footnotes` / `endnotes`.
- `target`: `text` (padrão) / `paragraph`. replace também aceita `table` / `row` e não pode levar `paragraph`. As granularidades estruturais `section` / `cell` / `table` / `row` / `column` / `style` estão em "Edição de estrutura e página" e "Edição de definição de estilo".
- `old_string`: casa literalmente com o texto original, com tolerância a pontuação de largura inteira ou meia largura; várias ocorrências no mesmo parágrafo geram erro, sem adivinhação. Em format com target=text, é ele que seleciona o texto, com a mesma regra de replace.
- `new_string`: o texto depois da substituição.
- `text`: em insert, o texto inserido; em comment, o corpo do comentário.
- `anchor`: em insert com target=text, o texto âncora dentro do parágrafo; o texto novo entra antes ou depois da âncora. Se omitido, entra no fim ou no início do parágrafo conforme position. Várias ocorrências no mesmo parágrafo geram erro.
- `position`: `after` (padrão) / `before`.
- `start_text` / `end_text`: texto inicial e final da seleção do comment; cada um casa por conta própria, e a seleção pode atravessar frases dentro do parágrafo. Se forem iguais, selecionam uma palavra; se ambos forem omitidos, selecionam o parágrafo inteiro.
- `end_key`: número do parágrafo final de um comentário entre parágrafos; se omitido, o fim fica dentro do parágrafo key.
- `reply_to`: `@N` responde ao comentário N do mesmo array de edits, com N a partir de 0; ou informe o número de um comentário já existente.
- `comment`: comentário vinculado a replace / insert / delete. O destaque do comentário cobre, por padrão, o alcance desta alteração, e não o parágrafo inteiro.
- `attrs`: substituição opcional de formatação. Em replace / insert, aplica-se ao texto novo; em format, ao texto selecionado ou ao parágrafo inteiro. É cumulativo: só muda o que está listado, e o resto é mantido. A key tem de estar dentro do permitido na tabela de formatos de attrs; o value, depois de trim, não pode ser vazio nem conter `;`. delete / comment não podem levar attrs.
- `link` / `bookmark` / `footnote` / `endnote` / `field` / `image`: seis campos adicionais; veja "Links, indicadores, notas, campos e imagens".

### format

| target | Obrigatório | O que altera |
|---|---|---|
| text (padrão) | key + old_string + attrs | Formatação de fonte do texto selecionado |
| paragraph | key + attrs; proibido levar old_string | Formatação de parágrafo do parágrafo inteiro |

- Só muda o que está listado em attrs; toda a outra formatação existente é mantida.
- old_string segue a mesma regra de replace: cópia literal e ocorrência única no parágrafo. Quando a seleção atravessa vários runs, o motor gera alterações de formatação run a run; elementos não textuais, como hiperlinks, ficam como estão.
- Em target=paragraph, a key tem de apontar para um número P; apontar para um número T é rejeitado.
- Gera alteração de formatação do Word, que pode ser aceita ou rejeitada no Word / WPS; `k5_docx_inspect` com `--what revisions` a conta na categoria de formatação.
- format não pode levar comment; para explicar o motivo, crie uma ação comment à parte. text / new_string / anchor também não podem aparecer.
- Targets estruturais: `section` / `cell` / `table` / `row` / `style` têm efeito direto, sem registro de alterações; veja "Edição de estrutura e página" e "Edição de definição de estilo".

### Tabela de formatos de attrs

13 keys de nível run, aplicáveis ao texto novo de replace / insert e a format com target=text:

| key | Função | Valor |
|---|---|---|
| `b` / `i` / `strike` | Negrito / itálico / tachado | `true` / `1` / `yes` / `on` ativam; qualquer outro valor desativa |
| `caps` / `smallCaps` | Todas em maiúsculas / versalete | Idem |
| `font-family` | Fonte | Nome da fonte; se tiver espaços, use aspas simples: `'Times New Roman'` |
| `font-size` | Tamanho da fonte | Meios pontos, `24` = 12 pt |
| `color` | Cor do texto | `#RRGGBB` ou `theme(accentN)` |
| `highlight` | Cor de realce | Nome da cor de realce do Word, como `yellow`, `green` |
| `shd` | Cor de sombreamento do texto | `#RRGGBB` |
| `u` | Estilo de sublinhado | Valor de sublinhado do Word, como `single`, `double`, `wave` |
| `char-spacing` | Espaçamento entre caracteres | twips |
| `vert` | Sobrescrito / subscrito | `superscript` / `subscript` |

Keys de nível de parágrafo, aplicáveis a format com target=paragraph:

| key | Função | Valor |
|---|---|---|
| `class` | Estilo de parágrafo | Nome do estilo ou styleId do bloco `<styles>` da visão de `k5_docx_read`, preenchido diretamente, como `normal`, `RiskWarning` |
| `jc` | Alinhamento | `left` / `center` / `right` / `both` |
| `ind-left` / `ind-right` / `ind-first` / `ind-hanging` | Recuo à esquerda / à direita / de primeira linha / deslocado | twips |
| `ind-first-chars` / `ind-left-chars` / `ind-right-chars` / `ind-hanging-chars` | Recuo de primeira linha / à esquerda / à direita / deslocado, em caracteres, que se adapta ao tamanho da fonte | Centésimos de caractere: `200` = 2 caracteres; mutuamente exclusivo com a key equivalente em twips: gravar uma limpa a outra |
| `spacing-before` / `spacing-after` | Espaçamento antes / depois do parágrafo | twips |
| `spacing-before-lines` / `spacing-after-lines` | Espaçamento antes / depois do parágrafo, em linhas | Centésimos de linha: `50` = 0,5 linha; mutuamente exclusivo com a key equivalente em twips |
| `line-spacing` | Espaçamento entre linhas | twips; com `spacing-line-rule` igual a `auto`, `240` = simples, `360` = 1,5, `480` = duplo |
| `spacing-line-rule` | Regra de interpretação do espaçamento entre linhas | `auto` / `atLeast` / `exact` |
| `keep-next` | Manter com o próximo parágrafo na mesma página | `true` / `1` / `yes` / `on` |
| `page-break-before` | Quebra de página antes do parágrafo | `true` / `1` / `yes` / `on` |
| `shd` | Cor de sombreamento do parágrafo | `#RRGGBB` |
| `outline-level` | Nível de estrutura de tópicos | Número, a partir de `0` |
| `border-top` / `border-bottom` / `border-left` / `border-right` | Bordas do parágrafo | `single`, sempre gera uma linha simples fina |
| `list` | Lista com marcadores / numerada | id da lista nos estilos da visão de `k5_docx_read`, como `L0001` |
| `list-level` | Nível da lista | Número, a partir de `0` |

3 keys de nível de linha, aplicáveis a format com target=row. Na visão de `k5_docx_read`, `<tr>` traz atributos de mesmo nome; sem valor, o atributo não é emitido, e com `header:"false"` ele é removido por inteiro:

| key | Função | Valor |
|---|---|---|
| `height` | Altura da linha | Inteiro positivo em twips |
| `height-rule` | Regra de altura da linha | `atLeast` / `exact` / `auto` |
| `header` | Repetir a linha de cabeçalho entre páginas | `true` / `false`, gera `w:tblHeader` |

Regras para os valores de attrs:

- Os valores de attrs têm de ser copiados antes de uma amostra de `k5_docx_read`; proibido inventar números. O bloco `<styles>` no topo da visão de `k5_docx_read` lista amostras de todos os estilos do documento, cada estilo repetido uma só vez: `<style attr="b:true;font-size:24" hint="…" name="…" type="p|r"/>`, e os key:value de `attr` têm unidades e significados iguais aos da tabela acima. Para deixar o alvo igual a uma amostra, copie para attrs os itens correspondentes do `attr` dela.
- Para ver a formatação efetiva completa de um estilo ou obter o styleId, use `k5_docx_read` com `--part styles`.
- Para mudar de uma vez todos os parágrafos de um estilo no documento, use format com target=style para alterar a definição do estilo; veja "Edição de definição de estilo".

### Edição de estrutura e página

Quando `target` é `section` / `cell` / `table` / `row` / `column`, só as combinações de action da tabela abaixo são válidas:

| target | action | key aponta para | Obrigatório | Opcional | Comportamento de alteração |
|---|---|---|---|---|---|
| `section` | format | key S da seção | attrs | — | Efeito direto, sem registro de alterações |
| `section` | insert | key P do parágrafo âncora | `position:"after"`, único valor válido | attrs; por padrão copia os atributos do bloco S seguinte mais próximo | Efeito direto, sem registro de alterações |
| `section` | delete | key S da seção embutida | — | — | Efeito direto; a key S da última seção do documento nunca pode ser excluída |
| `cell` | format | key P de qualquer parágrafo da célula | attrs | — | Efeito direto, sem registro de alterações |
| `table` | format | key T da tabela | attrs | — | Efeito direto, sem registro de alterações |
| `table` | insert | key P ou T do bloco âncora | `rows`, com o mesmo número de colunas em cada linha e não vazio | `position`; attrs se aplica a todo o texto novo | Entra no registro de alterações: cada linha com rev="ins", pode ter accept/reject |
| `table` | delete | key T da tabela | — | — | Entra no registro de alterações: todas as linhas com rev="del"; depois do accept, a tabela esvaziada é removida automaticamente |
| `table` | replace | key T da tabela | `rows`, com o mesmo número de colunas em cada linha e não vazio | `comment` vinculado à nova tabela | Entra no registro de alterações: expande em insert×table + delete×table, a tabela antiga marcada como excluída e a nova inserida |
| `row` | insert | Qualquer key P da linha de referência | `cells`, um parágrafo de texto por célula, pode ser string vazia | `position`, attrs | Entra no registro de alterações: copia o número de células da linha de referência; faltando, completa com células vazias; sobrando, rejeita |
| `row` | delete | Qualquer key P da linha-alvo | — | — | Entra no registro de alterações: a linha com rev="del" |
| `row` | format | Key P de qualquer parágrafo da linha | attrs | — | Efeito direto, sem registro de alterações; numa linha já marcada, as marcas ins/del são mantidas |
| `row` | replace | Qualquer key P da linha-alvo | `cells`, um parágrafo de texto por célula, pode ser string vazia | `comment` vinculado à nova linha | Entra no registro de alterações: expande em insert×row + delete×row, a linha antiga marcada como excluída e a nova inserida |
| `column` | insert | Key P de qualquer célula da coluna de referência | — | `position`; `cells` com o texto de cada linha, de cima para baixo; por padrão, parágrafos vazios | Efeito direto, sem registro de alterações |
| `column` | delete | Key P de qualquer célula da coluna-alvo | — | — | Efeito direto, sem registro de alterações |

Limites da semântica de alteração, que devem ser explicados à pessoa antes da entrega:

- Entram no registro de alterações e podem ter accept/reject: insert, delete e replace de row / table; runs inseridos de link / indicador / campo / imagem; inserção de marcas de referência de nota de rodapé / nota de fim; edição de texto no corpo de footnotes / endnotes.
- Efeito direto, sem registro de alterações: format de section / cell / table / row; insert / delete de column; alteração e criação de definição de estilo; inserção e exclusão de quebra de seção. Essas alterações não deixam marca e não podem ser rejeitadas no Word.

Regras de cells / rows:

- `cells`: array de strings. Obrigatório em insert row e replace row, um parágrafo de texto por célula, string vazia para célula vazia; se for mais curto que o número de células da linha de referência, completa com células vazias; se for mais longo, é rejeitado. Opcional em insert column, com o texto das novas células de cima para baixo; por padrão, a coluna inteira com parágrafos vazios.
- `rows`: array bidimensional de strings. Obrigatório em insert table e replace table, com linhas × células de texto; cada linha precisa ter o mesmo número de colunas e não pode ser vazio; um parágrafo de texto por célula, sem vários parágrafos.
- `table` / `row` em replace: o motor, na fase prepare, expande em duas alterações com registro, insert + delete, com a mesma key, primeiro o insert e depois o delete, e a nova tabela / linha volta à posição original; `comment` é vinculado à entrada insert; `position` pode vir, mas não tem efeito. Fora key / rows / cells / comment, proibido levar outros campos: `old_string` / `new_string` / `text` / `attrs` e os seis campos adicionais são todos proibidos; as mensagens de erro informam o índice `edit[N]` original, pois a expansão não muda o índice externo.
- `cells` / `rows` em combinações fora da tabela acima são rejeitados na hora. Alvos estruturais são mutuamente exclusivos com `old_string` / `new_string` / `text` / `anchor`. format nunca pode levar `comment`.

Tabela de keys de seção, com mesmos nomes e unidades dos atributos de `<section id="S1" …/>` na visão de `k5_docx_read`; a mesclagem é cumulativa: atributos não listados são mantidos e a mesma key é sobrescrita:

| key | Função | Valor |
|---|---|---|
| `pgW` / `pgH` | Largura / altura da página | twips, A4 retrato 11906 / 16838 |
| `orient` | Orientação da página | `portrait` / `landscape`; para paisagem, é obrigatório também trocar pgW / pgH entre si |
| `marTop` / `marRight` / `marBottom` / `marLeft` | Margem superior / direita / inferior / esquerda | twips |
| `marHeader` / `marFooter` / `marGutter` | Distância do cabeçalho ao topo / do rodapé à base / medianiz | twips |
| `colNum` | Número de colunas | Inteiro |
| `pgNumFmt` / `pgNumStart` | Formato do número de página / número inicial | Como `decimal`; inteiro |
| `titlePg` | Cabeçalho e rodapé diferentes na primeira página | `true` / `1` / `yes` / `on` |
| `sect` | Tipo de seção | `nextPage` / `continuous` etc. |

Tabela de keys de célula:

| key | Função | Valor |
|---|---|---|
| `width` | Largura da célula | dxa, igual a twips |
| `shd` | Cor de sombreamento | `#RRGGBB` |
| `valign` | Alinhamento vertical | `top` / `center` / `bottom` |
| `colspan` | Número de células mescladas na horizontal | Inteiro ≥1; `1` desfaz a mesclagem |
| `vmerge` | Mesclagem vertical | `restart` primeira célula / `continue` células seguintes / `none` desfaz |
| `border-top` / `border-bottom` / `border-left` / `border-right` | Bordas da célula | `single` / `none` |

Tabela de keys de tabela:

| key | Função | Valor |
|---|---|---|
| `jc` | Alinhamento horizontal da tabela inteira | `left` / `center` / `right` |
| `width` | Largura da tabela inteira | Número em dxa ou `auto` |
| `grid` | Tabela de larguras de coluna | Larguras de coluna em twips separadas por vírgula, como `"2000,3000,3784"`; reconstrói as larguras de coluna e sincroniza a largura das células por coluna; células mescladas ficam com a soma das colunas que atravessam |
| `borders` | Bordas da tabela inteira | `true` / `1` / `yes` / `on` geram linhas simples finas em cima, embaixo, à esquerda, à direita e internas horizontais e verticais; `false` remove |

Regras de unidade:

- twips é a principal unidade de comprimento, 1 cm ≈ 567. `ind-*` / `spacing-*` / `char-spacing` / configuração de página / largura de coluna e de célula usam sempre twips.
- A4 retrato tem pgW=11906, pgH=16838; para paisagem, troque os dois e use `orient:"landscape"`.
- Margens padrão do Word: superior e inferior 1440, esquerda e direita 1800.
- Unidade de caractere: centésimos de caractere; recuo de primeira linha de 2 caracteres = `"ind-first-chars": "200"`.
- Unidade de linha: centésimos de linha; 0,5 linha antes do parágrafo = `"spacing-before-lines": "50"`.
- Em largura de coluna e de célula, dxa é igual a twips. Em A4 retrato com margens padrão, a largura útil do texto é de cerca de 8306; o motor cria tabelas novas com largura total padrão de 8784; a soma das colunas de `grid` não pode ultrapassar a largura útil.

Exemplo de estrutura:

```json
[
  {"action": "format", "key": "S1", "target": "section", "attrs": {"marTop": "1440", "marBottom": "1440", "marLeft": "1800", "marRight": "1800"}},
  {"action": "format", "key": "S1", "target": "section", "attrs": {"orient": "landscape", "pgW": "16838", "pgH": "11906"}},
  {"action": "format", "key": "P43", "target": "paragraph", "attrs": {"ind-first-chars": "200"}},
  {"action": "format", "key": "P12", "target": "cell", "attrs": {"colspan": "3"}},
  {"action": "format", "key": "T2", "target": "table", "attrs": {"grid": "2000,3000,3784"}},
  {"action": "insert", "key": "P25", "target": "row", "position": "after", "cells": ["Produto", "Quantidade", "Preço unitário"], "comment": "Inclui uma linha de detalhe"},
  {"action": "insert", "key": "P30", "target": "table", "position": "after", "rows": [["Item", "Valor"], ["Entrada", "50000"], ["Saldo final", "150000"]]},
  {"action": "delete", "key": "P18", "target": "column"},
  {"action": "format", "key": "P12", "target": "row", "attrs": {"header": "true", "height": "600", "height-rule": "atLeast"}},
  {"action": "replace", "key": "P27", "target": "row", "cells": ["Produto", "Quantidade", "Preço unitário"], "comment": "Corrige todo o conteúdo da linha de detalhe"},
  {"action": "replace", "key": "T3", "target": "table", "rows": [["Item", "Valor"], ["Entrada", "50000"], ["Saldo final", "150000"]]}
]
```

### Edição de definição de estilo

Alterar uma definição de estilo muda ao mesmo tempo todos os parágrafos do documento que usam esse estilo. Antes, use `k5_docx_read` com `--part styles` para obter o styleId:

```json
[
  {"action": "format", "key": "a3", "target": "style", "attrs": {"font-size": "28", "b": "true"}},
  {"action": "format", "key": "Normal", "target": "style", "attrs": {"line-spacing": "360", "ind-first-chars": "200"}}
]
```

- `key` é o styleId, a chave estável `w:styleId`, e não o nome de exibição do estilo; copie direto da linha `<style id="…">` de `k5_docx_read` com `--part styles`. Se não encontrar, retorna DXE_UNKNOWN_KEY.
- As keys permitidas em attrs = união da tabela de keys de nível run com a de nível de parágrafo. Estilos de parágrafo aceitam as duas; estilos de caractere só aceitam keys de nível run, e keys de nível de parágrafo retornam DXE_BAD_MARKUP; estilos de tabela não são suportados.
- Sobrescrita por key: attrs é mesclado por sobrescrita nos atributos de caractere / parágrafo do estilo, e as keys não mencionadas são mantidas. Efeito direto, sem registro de alterações.
- Alterar um estilo invalida todas as visões já lidas: depois do save, é obrigatório refazer o read antes de continuar editando ou copiando amostras.
- Excluir estilo e alterar basedOn / name de estilo existente não são suportados.

Para criar um estilo, use insert×style. Quando o documento não tiver o estilo desejado, crie antes de usar; key é o novo styleId, e as propriedades vão no campo `style`:

```json
[
  {"action": "insert", "key": "RiskWarning", "target": "style",
   "style": {"name": "Alerta de risco", "type": "paragraph", "based_on": "Normal"},
   "attrs": {"b": "true", "color": "#C00000", "font-size": "28"}},
  {"action": "format", "key": "P43", "target": "paragraph", "attrs": {"class": "RiskWarning"}}
]
```

- O novo styleId tem de casar com `[A-Za-z_][A-Za-z0-9_]*`, ter ≤40 caracteres e não existir no documento; o nome de exibição `style.name` é obrigatório e único em todo o documento; `style.type` só pode ser `paragraph` (padrão) / `character`; `style.based_on` tem de ser um styleId existente, e se omitido usa o estilo padrão de parágrafo / caractere; attrs é opcional, união das keys de run e de parágrafo, estilos de caractere só aceitam keys de run, e `class` / `list` / `list-level` não são aceitos.
- Aplicação: no mesmo array ou em format×paragraph posterior, preencha direto `class:"<novo styleId>"` em attrs; o motor o traduz em `w:pStyle` gravado no parágrafo, e o parágrafo registra a alteração de formatação `w:pPrChange`, que pode ser aceita / rejeitada no Word.
- Criar estilo tem efeito direto, sem registro de alterações; o novo `w:style` entra depois do último estilo existente e recebe `w:customStyle="1"`; assim como format×style, invalida todas as visões já lidas, e é preciso refazer o read depois do save.

### Seções no meio do texto

- Um documento de seção única tem só um S1 no fim. Depois de inserir quebras de seção no meio do texto, surgem várias keys S, intercaladas na ordem do documento:

```text
P1 … P20  S1  P21 … P42  S2  P43 … conteúdo do anexo …  S3
```

- Os atributos da quebra de seção valem para o conteúdo que vem antes dela. O alcance de um bloco S que não está no fim vai do ponto de seção anterior até esse parágrafo, inclusive; o bloco S no fim do documento vale para todo o conteúdo depois dele. Inserir uma quebra de seção depois de um parágrafo coloca esse parágrafo e os anteriores em uma nova seção, e o conteúdo seguinte continua na seção que vem depois.
- `insert target=section` só aceita `position:"after"`; sem attrs, copia os atributos do bloco S seguinte mais próximo; com attrs, sobrescreve.
- `delete target=section` só exclui keys S embutidas; o parágrafo em si é mantido, e passam a valer os atributos da seção seguinte; a key S da última seção do documento nunca pode ser excluída.
- Inserção e exclusão de quebra de seção e formatação de seção têm efeito direto, sem registro de alterações; informe isso à pessoa na entrega.
- Dentro do mesmo save, a ordem das keys é estável: insert target=section não muda a numeração das keys S existentes, o novo bloco não tem key, e é proibido aplicar format à seção recém-inserida no mesmo save. Só no read seguinte ao save a ordem das keys é recalculada; depois disso, os blocos embutidos recebem números menores antes da última seção. Em vários saves, é obrigatório refazer o read a cada vez para obter as novas keys.

Exemplo de anexo em paisagem, com corpo em retrato e anexo final em paisagem; título do anexo em P43, último parágrafo do corpo em P42, e hoje só existe a última seção S1:

```json
[
  {"action": "insert", "key": "P42", "target": "section", "position": "after"},
  {"action": "format", "key": "S1", "target": "section",
   "attrs": {"orient": "landscape", "pgW": "16838", "pgH": "11906"}}
]
```

- Primeiro passo, inserir a quebra de seção depois de P42: os atributos da nova seção copiam por padrão o bloco S seguinte mais próximo, ou seja, a última seção original, ainda em retrato. Depois da inserção, os atributos da última seção original valem só para o anexo, e a formatação do corpo principal passa a ser definida pela quebra embutida recém-inserida.
- Segundo passo, formatar a última seção S1 como paisagem; dentro do mesmo save, as keys S existentes não são renumeradas pela inserção, e S1 continua apontando para a última seção.

### Links, indicadores, notas, campos e imagens

O conteúdo novo de `insert` / `replace` pode levar os campos adicionais abaixo; field só está disponível em insert:

| Campo | Forma | Combinações válidas | Semântica |
|---|---|---|---|
| `link` | `{"url":"https://…"}` ou `{"anchor":"nome do indicador"}` | insert / replace × text | Transforma o texto novo em hiperlink. url tem de ser http(s), senão DXE_URL_REJECTED; o indicador citado em anchor já tem de existir, inclusive criado antes no mesmo array; url / anchor, um ou outro: informar os dois retorna DXE_BAD_MARKUP |
| `bookmark` | `"nome"` | insert / replace × text | Grava âncoras de indicador dos dois lados do conteúdo novo, com id atribuído automaticamente. O nome tem de casar com `[A-Za-z_][A-Za-z0-9_]*`, não ser vazio, ter ≤40 caracteres e ser único no documento; nome repetido retorna DXE_BAD_MARKUP. Pode ser usado junto com link |
| `footnote` | `"texto da nota de rodapé"` | insert / replace × text | Insere na âncora a marca de referência da nota de rodapé, com registro de alterações; o conteúdo vai para footnotes.xml, em texto puro de um único parágrafo. Mutuamente exclusivo com endnote; essa edit não pode levar também text / new_string |
| `endnote` | `"texto da nota de fim"` | insert / replace × text | Igual a footnote, com o conteúdo gravado em endnotes.xml |
| `field` | String de instrução de campo `"PAGE"` | Só insert × text | Gera o campo e ativa automaticamente a atualização ao abrir. A primeira palavra da instrução só pode ser PAGE / NUMPAGES / SECTIONPAGES / DATE / TIME / REF / PAGEREF / STYLEREF; fora disso, retorna DXE_BAD_MARKUP |
| `image` | `{"b64":"…","ext":"png","width_emu":N,"height_emu":N}` | insert × text / paragraph | Insere imagem embutida, sem suporte a imagem flutuante. ext só pode ser png / jpg / jpeg / gif / bmp; b64 ≤10MB; por padrão, o tamanho é calculado pelos pixels do cabeçalho da imagem, ×9525 EMU/px; se não for possível ler, usa 200px; informando só um lado, o outro é calculado na proporção. O run inserido leva registro de alterações |

- Os seis campos só são válidos nas combinações da tabela acima; com link / bookmark, target tem de ser text, que já é o padrão; os seis campos são mutuamente exclusivos com cells / rows; link e bookmark podem ser usados juntos; footnote e endnote são mutuamente exclusivos.
- Em insert com field / image, text é opcional e, se informado, é o texto comum que vem antes do campo / imagem; em edit com footnote / endnote, text / new_string têm de estar ausentes.
- No part de cabeçalho e rodapé, field / image funcionam do mesmo modo que no corpo.

Rodapé "Página X de Y páginas": várias entradas insert combinando texto + PAGE + NUMPAGES; insert de nível text sem anchor entra em ordem no fim do parágrafo; para centralizar, acrescente uma format com target=paragraph `{"jc":"center"}`:

```json
[
  {"action": "insert", "part": "footer:rId1", "key": "P1", "target": "text", "text": "Página "},
  {"action": "insert", "part": "footer:rId1", "key": "P1", "target": "text", "field": "PAGE"},
  {"action": "insert", "part": "footer:rId1", "key": "P1", "target": "text", "text": " de "},
  {"action": "insert", "part": "footer:rId1", "key": "P1", "target": "text", "field": "NUMPAGES"},
  {"action": "insert", "part": "footer:rId1", "key": "P1", "target": "text", "text": " páginas"}
]
```

Link externo + indicador + referência cruzada REF:

```json
[
  {"action": "insert", "key": "P43", "target": "paragraph",
   "text": "3.4 A lista detalhada de entrega consta do Anexo I", "bookmark": "delivery_clause"},
  {"action": "insert", "key": "P12", "anchor": "cronograma de entrega", "text": " (ver cláusula 3.4)",
   "link": {"anchor": "delivery_clause"}},
  {"action": "insert", "key": "P20", "anchor": "conforme exposto acima", "field": "REF delivery_clause \\h"},
  {"action": "insert", "key": "P55", "anchor": "normas regulatórias", "text": " (versão mais recente publicada no site oficial)",
   "link": {"url": "https://example.com/rules"}}
]
```

Inserir nota de rodapé:

```json
[
  {"action": "insert", "key": "P36", "anchor": "saldo final",
   "footnote": "O saldo final corresponde a 20% do preço total do contrato e será pago em até sete dias após o aceite."}
]
```

Logo no cabeçalho; se o documento não tiver cabeçalho, chame antes `k5_docx_ensure_part` para obter o nome do part e então insira a imagem:

```json
[
  {"action": "insert", "part": "header:rId1", "key": "P1", "target": "text",
   "image": {"b64": "<imagem em base64>", "ext": "png", "width_emu": 1714500, "height_emu": 419100}}
]
```

### Edição do texto de notas de rodapé / notas de fim

- `k5_docx_read` com `--part footnotes` / `endnotes` devolve os parágrafos de cada nota como blocos `<p>` comuns e as tabelas como blocos `<table>`; o atributo de bloco `note="N"` marca o vínculo, como `<p id="P3" note="2">`; separator e continuationSeparator não são visíveis nem editáveis.
- save com `part:"footnotes"` segue o mesmo processamento do corpo: replace / insert / delete / format × text / paragraph estão todos disponíveis, as alterações entram no registro de alterações, e na gravação tudo volta à nota original conforme o atributo note.
- O texto da nota pode ser todo marcado como excluído, mas a nota em si não desaparece: na v2, excluir é uma marca de alteração, e não uma remoção física; depois de aceitar a alteração, o texto da nota fica vazio, mas o elemento `w:footnote` e a referência no corpo continuam lá. Para remover por completo uma nota de rodapé, exclua o trecho do corpo que contém a marca de referência, com delete×paragraph e registro de alterações, e depois aceite a alteração.
- As referências de nota de rodapé / nota de fim do corpo aparecem na visão como marcas autocontidas `<footnote-ref id="2"/>` / `<endnote-ref id="2"/>`; não são texto, e é proibido selecioná-las com edit de nível text.

### As sete posições de inserção de insert

| target | anchor | position | Onde entra |
|---|---|---|---|
| text | Com | after (padrão) | Depois do texto âncora |
| text | Com | before | Antes do texto âncora |
| text | Sem | after | No fim do parágrafo, padrão quando tudo é omitido |
| text | Sem | before | No início do parágrafo |
| paragraph | — | after (padrão) | Depois do parágrafo key |
| paragraph | — | before | Antes do parágrafo key |
| section | — | after, único valor válido | Quebra de seção depois do parágrafo key |

- Para inserir antes de um parágrafo: use a key do parágrafo anterior com after, ou a key do próprio parágrafo com before; as duas formas são aceitas.
- Vários parágrafos seguidos têm de ser divididos em várias edits, uma por parágrafo, cada um herdando a formatação e levando o comentário de forma independente. Proibido usar quebra de linha no text de uma edit para gravar vários parágrafos.
- A herança de formatação é automática no motor: o novo parágrafo de insert copia a formatação do parágrafo âncora; o texto novo de insert / replace herda a fonte do texto âncora ou do texto substituído, sem afetar a formatação do parágrafo. Por padrão, não indique fonte nas edits; se for mesmo necessário definir a formatação do texto novo, acrescente attrs a essa edit, com a mesma regra cumulativa: só muda o que está listado.

## `k5_docx_validate` — só validar as edits, sem gravar arquivo

`k5_docx_validate` com o arquivo e as edits de edits.json.

- Chamada obrigatória antes do save. Valida o array completo de edits, incluindo a ancoragem das ações comment.
- Informa de uma só vez os problemas de correspondência de todas as edits: old_string / anchor não encontrados, várias ocorrências no mesmo parágrafo, falha de ancoragem de comentário, indicando edit[N] + motivo, com N a partir de 0.
- O motor não recua nem degrada: se não encontrou, não encontrou; corrija as edits e tente de novo.

## `k5_docx_inspect` — consultar o estado do documento

`k5_docx_inspect` com o arquivo (ex.: comentado.docx) e `--what revisions`, `--what comments` ou `--what headers_footers`.

- `revisions`: número de marcas de alteração, del / ins / formatação
- `comments`: número de comentários
- `headers_footers`: lista de parts de cabeçalho e rodapé, com rId + tipo + resumo da primeira linha

## `k5_docx_transform` — aceitar / rejeitar alterações

`k5_docx_transform` com o arquivo (ex.: comentado.docx) e `op: "accept"` ou `op: "reject"`, e o destino no Cofre; `author` traz o nome do autor.

`ids` é opcional e limita o aceite / rejeição a essas alterações; sem ele, vale para todas. `author` assina a operação.

## extract-text / sanitize — anonimização para envio externo

`extract-text` com `--file contrato.docx` e `--out all-parts.txt`; `sanitize` com `--file contrato.docx`, `--mapping mapping.json` e `--out anonimizado.docx`.

- `extract-text` cobre corpo, cabeçalho, rodapé, comentários, notas de rodapé e notas de fim.
- `sanitize` faz substituição comum com o mapping `{placeholder: texto original}`, sem criar novas marcas de alteração. Depois da substituição, confere que não resta nada no texto visível sem as tags XML; atributos XML ficam fora dessa conferência, e em documentos com alterações / comentários o nome do autor no atributo `w:author` é mantido. Para anonimizar também o nome do autor, aceite antes todas as alterações e exclua os comentários.
- `sanitize` é a única forma de gravação em DOCX de contract-desensitize.

> Ainda não disponível no Tensor Jud: não prometa a cópia anonimizada em DOCX.

## `k5_docx_ensure_part` — criar o part de cabeçalho ou rodapé

Uma só chamada faz envio → criação → regravação (pelo servidor do Tensor Jud, sem upload/curl/download manual). Se o documento não tiver cabeçalho / rodapé, crie primeiro e, com o nome do part em mãos, siga o fluxo normal de read / save:

`k5_docx_ensure_part` com o arquivo e `part: "header"` ou `part: "footer"`.

- Retorna `{"ok":true,"rid":"rId7","part":"header:rId7","existed":false,"out_url":"…"}`, e o resultado já é regravado no próprio `--file`; depois, `k5_docx_read` com `--part header:rId7` / save com part editam normalmente.
- `--kind` (`header` / `footer`) corresponde à escolha entre `k5_docx_ensure_part` e `k5_docx_ensure_part`; `--page-kind` só pode ser `default` seção padrão / `first` primeira página, ativa titlePg automaticamente / `even` páginas pares; o padrão é `default`.
- Chamar de novo é seguro: se já existir o cabeçalho / rodapé desse page-kind, retorna o rid existente com `existed:true`, sem criar outro.
- Logo no cabeçalho ou número de página no rodapé: depois de criar, edite o part correspondente conforme os exemplos de "Links, indicadores, notas, campos e imagens".

## Demais subcomandos

```text
validate-docx --file X.docx            # validação de integridade da estrutura OOXML, no nível de parts/rels
compare --base antigo.docx --revised novo.docx --out diferencas.docx   # diferenças entre duas versões, gera comparativo com marcas de alteração
compare-report --base antigo.docx --revised novo.docx            # relatório estruturado das diferenças; falha lógica retorna exit≠0
embed-image --file X.docx --image imagem.png --out Y.docx      # descontinuado; para inserir imagem, use o campo image do save
enable-update-fields --file X.docx --out Y.docx            # atualiza campos automaticamente ao abrir
latex-to-omml 'E=mc^2'                                    # converte LaTeX em Office Math
unit-convert cm-to-emu 100                                # conversão cm/inch ↔ EMU
```

## Fluxo de trabalho

```
k5_docx_read do texto integral → revisar parágrafo por parágrafo e registrar os problemas → montar um único edits.json → k5_docx_validate → k5_docx_save gera o docx comentado → k5_docx_inspect confere → concluído
```

- Cada contrato mantém um único edits.json. Com vários documentos, nomeie pelo arquivo, como `contratoA_edits.json`.
- Alteração e comentário na mesma entrada: replace / insert / delete levam direto o campo `comment`; para só dar opinião sem alterar o texto, use a ação `comment`; para só mudar a formatação sem alterar o texto, use a ação `format`.
- Chame save uma única vez. `k5_docx_inspect` confere revisions e comments separadamente; os warnings de âncora de comments têm de ser zero; se não forem, corrija as âncoras.

## Regras de redação

- `old_string` / `anchor` / `start_text` / `end_text` têm de ser trechos contínuos do texto original, literalmente iguais; proibido abreviar, atravessar parágrafos ou confiar na memória. Na dúvida, refaça o read do parágrafo e copie literalmente.
- Alcance mínimo: uma edit seleciona só as palavras que de fato mudam. `old_string` seleciona só a parte alterada, proibido selecionar a frase ou expressão inteira; `new_string` traz só o que foi acrescentado, proibido redigitar o que não mudou antes e depois. As marcas de alteração e o alcance do comentário acompanham a seleção; uma seleção grande demais cobre texto não relacionado no Word / WPS e divide a linha de chamada do comentário.
- Várias alterações em um parágrafo se dividem em várias edits; a alteração que precisa de explicação leva `comment` na mesma entrada.
- Excluir algumas palavras: `delete` + `old_string`. Excluir o parágrafo inteiro, com a marca de parágrafo e a numeração automática: `delete` + `target:"paragraph"`, só com key, proibido levar old_string.
- Grandes mudanças de cláusula, por padrão, se dividem em várias alterações mínimas: o que muda com `replace` de pequeno alcance, o que é novo com `insert`, o que sai com `delete`, e é proibido incluir no alcance da alteração o texto igual ao original. Só quando quase não houver repetição com o original troque o parágrafo inteiro: `replace` de nível text, old_string copia literalmente todo o texto original, e new_string traz todo o texto novo.
- Acrescentar texto no fim do parágrafo: `insert`, nível text, sem anchor. No início do parágrafo, use `position:"before"`. Para inserir antes ou depois de palavras específicas, use `anchor` + `position`.
- Acrescentar parágrafo novo: `insert` + `target:"paragraph"`, com key no parágrafo âncora; por padrão entra depois do parágrafo key, e `position:"before"` insere antes. Vários parágrafos seguidos se dividem em várias entradas, uma por parágrafo.
- Comentário puro usa a ação `comment`, no mesmo edits.json das alterações, em ordem; proibido criar um comments.json à parte.
- Mudar formatação usa `format`: negrito / vermelho no texto selecionado usa target=text + old_string + attrs; espaçamento entre linhas / recuo / alinhamento do parágrafo inteiro usa target=paragraph + attrs. Só muda o que está listado em attrs, e nenhuma palavra do texto é alterada.
- Os valores de attrs são copiados tal como estão das amostras de estilo da visão de `k5_docx_read`; proibido inventar; value não pode conter `;`.
- Mudar a configuração de página usa `format` + `target:"section"`, com key no número S de `<section id="S1" …/>` da visão de `k5_docx_read`; atributos não listados em attrs são mantidos.
- Inserir linha: em `cells`, um parágrafo de texto por célula, string vazia para célula vazia, e o comprimento não pode ultrapassar o número de células da linha de referência; inserir tabela: em `rows`, cada linha tem de ter o mesmo número de colunas e não ser vazia. Para trocar todo o conteúdo da tabela / linha, use `replace` + `target:"table"` / `target:"row"`. Para ajustar só a altura da linha / a repetição da linha de cabeçalho entre páginas, use `format` + `target:"row"`.
- Mudar definição de estilo usa `format` + `target:"style"`, com key no styleId, e não no nome de exibição; criar estilo usa `insert` + `target:"style"`, e depois de criado, no mesmo array, use `format` + `target:"paragraph"` com class para aplicá-lo ao parágrafo.
- Conteúdo gerado por campo (entradas de sumário, números de página, referências cruzadas) não pode ser editado à mão com `replace`/`insert`/`delete`: o motor rejeita de imediato; quanto aos números de página, depois que a formatação e a paginação se estabilizarem, execute o subcomando `enable-update-fields` (não é uma entrada de edits) para atualizar os campos ao abrir e reconstruir o sumário.
- Em seções no meio do texto, lembre-se sempre de que os atributos da quebra de seção valem para o conteúdo que vem antes dela: para passar um anexo a paisagem, primeiro faça insert target=section depois do último parágrafo antes do anexo, e então aplique format de landscape à key S da última seção.
- Para adicionar hiperlink / indicador / nota de rodapé / campo de número de página / imagem, leve o campo adicional correspondente em insert / replace; o número de página no rodapé usa várias entradas insert combinando texto + PAGE + texto + NUMPAGES.
- Se o documento não tiver cabeçalho / rodapé, chame antes `k5_docx_ensure_part` para criar o part, e então faça read / save nesse part.

## Erros comuns

| Erro | Causa | Solução |
|---|---|---|
| Protocolo atualizado para v2; reconstrua as edits conforme a nova SKILL | edits.json está em formato v1: tem campos v1 abolidos, ou falta action ou key | Reconstrua edits.json com as cinco ações; a v2 não tem as semânticas implícitas de old_string vazio = acrescentar e início com quebra de linha = novo parágrafo |
| DXE_NO_MATCH old_string não encontrado nesse parágrafo | Trecho impreciso, com erro de digitação, ou key errada | Refaça o read do parágrafo e copie literalmente o original; o motor não recorre a substituição em texto puro |
| DXE_AMBIGUOUS_MATCH várias ocorrências no mesmo parágrafo | old_string / anchor curto demais, casa com vários pontos do parágrafo | Alongue o texto selecionado e tente de novo |
| DXE_BAD_MARKUP replace não aceita substituição do parágrafo inteiro | replace levou target=paragraph, ou não levou old_string | Divida em replace de pequeno alcance + insert; se for mesmo preciso trocar o parágrafo inteiro, use replace de nível text, com old_string copiando literalmente todo o texto original |
| start_text / end_text não encontrado | O texto âncora do comentário não é literal | Refaça o read e copie literalmente; proibido rebaixar para comentário do parágrafo inteiro |
| Sem formatação para herdar; geração de texto sem formatação recusada | O documento não oferece nenhuma formatação herdável | Verifique o próprio documento e trate esse ponto manualmente |
| save informa que expect_hash não confere | O docx foi alterado depois do read | Refaça o read para obter o novo hash e as novas keys |
| read devolve caracteres ilegíveis | .docx aberto com cat / read | Use apenas `k5_docx_read` |
| save bem-sucedido, mas inspect mostra zero alterações | old / new do replace são iguais, nada mudou | Verifique se new_string é mesmo diferente de old_string |
| DXE_BAD_MARKUP attrs só se aplica a replace/insert/format | Edit de delete ou comment levou attrs | Retire attrs; para formatação, use a ação format |
| DXE_BAD_MARKUP a ação format ainda não aceita comentário inline | Edit de format levou comment | Crie uma ação comment à parte para explicar o motivo |
| DXE_BAD_MARKUP key de attrs fora do permitido ou value com ponto e vírgula | A key não está na tabela de formatos de attrs, ou o value contém `;` | Ajuste a key conforme a tabela de formatos de attrs; retire `;` do value |
| DXE_BAD_MARKUP format target=paragraph só aceita bloco de parágrafo | A key apontou para um número T de bloco de tabela | Use o número P de um parágrafo dentro da tabela |
| DXE_BAD_MARKUP cells / rows só se aplicam a row de insert/replace, a column de insert e a table de insert/replace | cells / rows em combinação fora da tabela acima | Inserir / trocar linha usa cells, inserir / trocar tabela usa rows; nas demais ações, retire esses dois campos |
| DXE_BAD_MARKUP prefixo de key errado no target estrutural | format de section com key não S, format / replace de table com key não T | section usa número S, table usa número T; cell / row / column sempre usam o número P de um parágrafo da célula |
| DXE_BAD_MARKUP rows tem de ser array bidimensional retangular e não vazio | As linhas de rows têm números de colunas diferentes ou o conjunto está vazio | Mesmo número de colunas em cada linha, pelo menos uma linha; célula vazia usa string vazia `""` |
| DXE_BAD_MARKUP replace×table / replace×row com campo proibido ou sem rows / cells | Substituição de tabela / linha inteira levou também old_string / new_string / text / attrs / campos adicionais, ou não trouxe rows / cells | Só aceita key + rows / cells + comment opcional; para alteração em nível de texto, use replace de nível text |
| DXE_BAD_MARKUP key de attrs de format target=row fora do permitido no nível de linha | O nível de linha só tem as três keys height / height-rule / header | Altura da linha usa `height` em twips, regra de altura usa `height-rule`, repetição da linha de cabeçalho entre páginas usa `header` |
| DXE_BAD_MARKUP height não é inteiro positivo / valor inválido em height-rule / header | height não é inteiro positivo em twips, height-rule fora de atLeast / exact / auto, header fora de true / false | height com inteiro positivo; height-rule só `atLeast` / `exact` / `auto`; header só `true` / `false` |
| DXE_UNKNOWN_KEY estilo inexistente | A key de format target=style não é um styleId válido; é comum usar por engano o nome de exibição como key | `k5_docx_read` com `--part styles`, copie o id da linha `<style id="…">` |
| DXE_BAD_MARKUP estilo de caractere não aceita atributos de parágrafo | format×style / insert×style de estilo de caractere levou key de nível de parágrafo | Estilo de caractere só aceita keys de nível run; para necessidades de parágrafo, altere o estilo de parágrafo ou aplique format parágrafo a parágrafo |
| DXE_BAD_MARKUP key de insert target=style inválida ou já existente | O novo styleId não segue `[A-Za-z_][A-Za-z0-9_]*`, passa de 40 caracteres ou repete um styleId existente | Troque por um id válido e livre; antes, confirme com `k5_docx_read` e `--part styles` que está livre |
| DXE_BAD_MARKUP style.name repetido / type inválido / name ausente | O nome de exibição repete um estilo existente, sem diferenciar maiúsculas, type fora de paragraph / character, ou name não informado | name único em todo o documento; type só paragraph / character, padrão paragraph |
| DXE_UNKNOWN_KEY based_on aponta para estilo inexistente | style.based_on não é um styleId existente | Copie um id existente de `k5_docx_read` com `--part styles`, ou omita based_on |
| DXE_BAD_MARKUP instrução de campo não suportada | A primeira palavra de field está fora do permitido | Use só PAGE / NUMPAGES / SECTIONPAGES / DATE / TIME / REF / PAGEREF / STYLEREF |
| DXE_BAD_MARKUP indicador já existe / nome de indicador inválido | bookmark repetido, ou fora de `[A-Za-z_][A-Za-z0-9_]*`, ≤40 caracteres | Troque por um nome válido e único; letras, números e sublinhado, começando com letra ou sublinhado |
| DXE_URL_REJECTED / DXE_BAD_MARKUP url / anchor de link não podem vir juntos, url tem de ser http(s) | Os dois informados juntos, ou protocolo de url errado | Link externo só com url, obrigatoriamente http / https; salto interno só com anchor |
| DXE_BAD_MARKUP footnote e endnote são mutuamente exclusivos | A mesma edit levou footnote e endnote | Uma entrada insere um só tipo; se precisar dos dois, divida em duas |
| DXE_BAD_MARKUP b64 da imagem acima do limite ou ext não suportada | b64 acima de 10MB, ou ext fora de png / jpg / jpeg / gif / bmp | Comprima a imagem ou converta o formato e tente de novo |
| DXE_BAD_TARGET esse part não aceita edição | save enviado a part não editável, como separator ou parts de modelo | Edite só corpo / cabeçalho / rodapé / footnotes / endnotes; proibido enviar escrita a outros parts |
| DXE_BAD_TARGET os parágrafos da nota de rodapé N não podem ser todos excluídos | Verificação de proteção do motor, que edições v2 normais não acionam | Para remover por completo uma nota de rodapé: exclua no corpo o parágrafo que contém a referência, com delete×paragraph, e depois aceite a alteração |
| DXE_BAD_MARKUP edit com footnote / endnote não pode levar também text / new_string | A edit que insere referência de nota trouxe também text | A marca de referência é todo o conteúdo inserido; o texto da nota vai no campo footnote |
