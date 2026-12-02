# Skills jurídicas da Justisia

Tradução para pt-BR das 29 skills que a z.ai publica para o Brasil no [Legal MCP](https://docs.z.ai/guides/legal-mcp#26-brazil). `legal-core-rules` entra inteira no prompt do chat; as outras 28 aparecem no catálogo e chegam ao modelo por `k5_skills_load`.

Depois de editar, a partir de `apps/web`:

```sh
pnpm skills:generate
pnpm skills:check
```

## O que difere do original

São traduções, com estas trocas por causa do ambiente:

- Referências a Zwork, AutoClaw, pastas `outputs` e catálogo de skills deles viraram caso, Cofre, documentos da Justisia e `k5_skills_load`.
- `legal-core-rules`: saíram os trechos sobre bases chinesas, marcas de citação `[[legal:...]]`, Japão e separação entre versão chinesa e internacional. A jurisdição ativa é o Brasil.
- `legal-docx` e `legal-research-drafting`: os scripts Python viraram `k5_artifacts_draft` e `k5_artifacts_export_docx`, porque Python não roda no servidor da Justisia.
- `legal-docx-revisor`: os comandos da CLI viraram as ferramentas `k5_docx_*`, que chamam o MCP `legal-dxe` do z.ai.

## Ainda sem ferramenta na Justisia

- `legal-docx-revisor`: `validate-docx`, `compare`, `compare-report`, `embed-image`, `enable-update-fields`, `latex-to-omml` e `unit-convert` não têm ferramenta correspondente.
- `contract-desensitize`: o comando `sanitize` não existe no MCP. A skill avisa no início, mas os passos 3 a 5 ainda o mencionam.
- `tabular-review`: não há saída `.xlsx` nem CSV pela Justisia; `k5_artifacts_page` é o caminho disponível.

## Conflitos com os playbooks

Regra no prompt: se um playbook cobre o pedido, ele vem primeiro e prevalece onde divergir.

Decidido em 04/11/2026: as marcas de verificação dos playbooks ficam (conflito 1); a "Nota ao revisor" saiu dos playbooks (conflito 2); DOCX enviado pela pessoa volta também em Word com controle de alterações (conflito 3).

| # | Tema | Skills | Playbooks |
|---|---|---|---|
| 1 | Citação de memória: as skills proíbem; os playbooks permitem com marca (`[consolidado]`, `[verificar-dispositivo]`) e reaproveitam `[conferido out/2026]` sem nova conferência | `legal-core-rules`, `contract-review`, `element-analysis`, `is-this-a-problem`, `legal-interpretation-argument` e outras | Regra comum, todos os 13 |
| 2 | Vestígio de IA: as skills mandam não deixar nenhum; os playbooks fecham com "Nota ao revisor", marcas e aviso de rascunho | `legal-core-rules`, `legal-docx-revisor`, `legal-research-drafting` | Regra comum, todos os 13 |
| 3 | Formato do entregável: `.docx` com controle de alterações por padrão contra quadro em markdown no chat | `legal-core-rules`, `contract-review`, `review` | `revisao-contrato`, `revisao-contrato-operador`, `revisao-nda` e a regra comum sobre `k5_artifacts_draft` |
| 4 | Lado representado: parar e esperar antes de ler o contrato contra campo a preencher na saída, sem trava | `contract-review` | `revisao-contrato`, `revisao-contrato-operador`, `revisao-nda` |
| 5 | Pesquisa na web: fazer junto contra perguntar antes | `legal-core-rules` | Regra comum, todos os 13 |
| 6 | Linguagem de aprovação: nunca dizer "aprovado" ou "pronto para assinar" contra status como "pode seguir", "dá para assinar?" e "assinar" | `is-this-a-problem`, `stakeholder-summary`, `contract-review`, `review` | `revisao-nda`, `revisao-contrato`, `revisao-contrato-operador`, `triagem-tratamento`, `revisao-publicidade` |
| 7 | Posição e responsável sem regra do escritório: "não invente; a confirmar" contra padrão assumido | `contract-review`, `review`, `escalation-flagger` | `revisao-contrato`, `revisao-contrato-operador`, `revisao-nda`, `requisicao-titular`, `triagem-citacao`, `prazos-renovacao` |
| 8 | Semáforo: não esconder incerteza atrás de uma cor contra resultado em cor | `feature-risk-assessment` | `triagem-tratamento`, `classificacao-vinculo`, `revisao-desligamento`, `revisao-nda`, `revisao-lancamento` |
| 9 | Vocabulário de marcas: `[PESQUISA NECESSÁRIA]`, `[obtido — fonte primária]` e outras contra `[verificar]` e afins | `legal-analysis-memo`, `case-brief`, `research-start` | Regra comum, todos os 13 |
| 10 | Saída tabular: CSV e planilha contra `k5_artifacts_page`, sem bloco de código | `tabular-review` | Regra comum, todos os 13 |

## Origem

Baixado de `autoglm-public-oss.z.ai/autoclaw/autoclaw-skills/` em 04/11/2026. `amendment-history`, `escalation-flagger`, `feature-risk-assessment`, `is-this-a-problem`, `matter-briefing`, `review`, `stakeholder-summary` e `tabular-review` derivam do [anthropics/claude-for-legal](https://github.com/anthropics/claude-for-legal), sob Apache 2.0. A licença das outras 21 não foi verificada.
