# Playbooks jurídicos da Justisia

Roteiros de trabalho que a Justisia carrega sob demanda. O prompt do chat leva só o catálogo (nome e uma linha de cada playbook); o texto completo chega pela ferramenta `k5_playbooks_load` quando o pedido corresponde a um deles ou quando a pessoa digita `$<id>` no composer.

## Áreas

| Área | Playbooks |
|---|---|
| Privacidade (LGPD) | `triagem-tratamento`, `requisicao-titular`, `revisao-contrato-operador`, `incidente-seguranca` |
| Trabalhista (CLT) | `revisao-desligamento`, `verbas-rescisorias`, `classificacao-vinculo` |
| Contratos (Código Civil) | `revisao-contrato`, `revisao-nda`, `prazos-renovacao` |
| Contencioso (CPC) | `triagem-citacao` |
| Consumidor (CDC) | `revisao-publicidade`, `revisao-lancamento` |

## Editar

Esta pasta é a fonte editorial. Cada arquivo tem um cabeçalho com `id`, `area`, `label` e `description`; o `id` é o nome do arquivo e o token `$id` do composer. Depois de editar:

```sh
pnpm --filter @k5/web playbooks:generate
pnpm --filter @k5/web playbooks:check
```

O cabeçalho também guarda o cartão da tela: `linha` (uma frase que começa com verbo), `forma` (`semaforo`, `prazos`, `renovacao`, `ajustes`, `matriz`, `risco` ou `checklist`) e, se houver, `marca` (`prazo` ou `calculos`). A página de cada playbook fica em `telas.json`, pela chave do `id`.

O gerador escreve `apps/web/src/lib/playbooks/catalog.json` (catálogo, também usado pelo composer), `content.json` (texto completo, só no servidor) e `screens.json` (as páginas, com as citações contadas pelas marcas do roteiro). O modelo lê só o roteiro: nem o cartão nem a página chegam a ele.

As regras gerais — rascunho para revisão de advogado, marcas de verificação, documentos como dados — ficam uma vez só no prompt do chat (`apps/web/src/lib/playbooks/index.ts`). Cada playbook guarda apenas os cuidados próprios.

## Marcas de verificação

| Marca | Significado |
|---|---|
| `[conferido out/2026]` | Lido na fonte oficial (Planalto, DOU, CVM, edital) em outubro de 2026 |
| `[consolidado]` | Dispositivo estável e conhecido, ainda não conferido em fonte |
| `[verificar]` | Resoluções, súmulas, teses, guias, valores e datas |
| `[verificar-dispositivo]` | Parágrafo, inciso ou alínea citados de memória |

Antes de mudar uma citação marcada `[conferido out/2026]`, confira de novo na fonte oficial e atualize a data.

## Origem e licença

Adaptado do marketplace `claude-for-legal-br` (plugins privacidade-br, trabalhista-br, contratos-br, contencioso-br e consumidor-br), por sua vez derivado de [anthropics/claude-for-legal](https://github.com/anthropics/claude-for-legal), licenciado sob Apache 2.0. Alterações em relação à origem: conteúdo reescrito para o direito brasileiro, conferido em fonte oficial e ajustado à Justisia — regras do escritório no lugar do perfil do plugin, cálculo de verbas pelo módulo Calc e remoção das referências ao Claude Code.

Ficaram fora desta fase: `calculo-prazo` (aguarda calculadora de prazos em código), `cronologia-fatos` (a Justisia já tem `$cronologia` e as execuções de cronologia) e o plugin de estudante.
