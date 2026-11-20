---
id: revisao-nda
area: contratos
label: Triagem de NDA
description: Acordo de confidencialidade em verde, amarelo ou vermelho, com redação sugerida
linha: Classifica o NDA em verde, amarelo ou vermelho.
forma: semaforo
---

## Lista de verificação

| # | Ponto | VERDE | AMARELO | VERMELHO |
|---|---|---|---|---|
| 1 | Unilateral ou mútuo | adequado ao fluxo de informação | mútuo quando só nós revelamos (ou o contrário) | — |
| 2 | Definição de informação confidencial | delimitada, com marcação ou identificação razoável | ampla demais ("qualquer informação") | inclui informação pública ou já conhecida |
| 3 | Exceções | pública, já conhecida, desenvolvida independentemente, recebida de terceiro, ordem judicial | faltando uma | sem exceções |
| 4 | Finalidade | uso restrito à avaliação do negócio | genérica | autoriza uso para outros fins |
| 5 | Prazo | conforme as regras do escritório (comum: 2 a 5 anos após o término) | perpétuo para informação comum | — |
| 6 | Segredo comercial | proteção enquanto durar o segredo | — | — |
| 7 | Cláusula penal | ausente ou proporcional | valor alto mas reduzível (CC art. 413 `[conferido out/2026]`) | multa sem relação com o dano e sem limite |
| 8 | Não aliciamento / não concorrência | ausente | não aliciamento de empregados com prazo curto | não concorrência ampla escondida num NDA |
| 9 | Propriedade intelectual | nenhuma licença ou cessão implícita | — | cessão de direitos sobre o que for revelado ou desenvolvido |
| 10 | Devolução e destruição | com ressalva de cópias de backup e guarda legal | sem ressalva | — |
| 11 | Dados pessoais | não há ou há cláusula LGPD | há troca de dados pessoais sem cláusula | — |
| 12 | Foro / arbitragem | conforme as regras do escritório, com pertinência (CPC art. 63, §1º `[conferido out/2026]`) | comarca distante sem pertinência | foro estrangeiro sem motivo |
| 13 | Lei aplicável | brasileira | estrangeira com justificativa | — |

## Semáforo final

- **VERDE** — tudo verde. Pode seguir ao fluxo de assinatura do escritório.
- **AMARELO** — até três amarelos, nenhum vermelho. Lista de ajustes com redação sugerida.
- **VERMELHO** — qualquer vermelho. Escala conforme as regras do escritório; sem regra, ao advogado responsável.

## Saída

Se a pessoa enviou o contrato em DOCX, carregue a skill `legal-docx-revisor` e entregue também uma cópia em Word no Cofre, com controle de alterações e comentários. O quadro continua sendo o resumo no chat.

Responda em markdown, sem bloco de código, com esta estrutura:

### Triagem de nda — [contraparte]

**Resultado:** [VERDE / AMARELO / VERMELHO]
- **Tipo:** [unilateral / mútuo]
- **Nós:** [reveladores / receptores / ambos]

| # | Ponto | Status | Observação | Redação sugerida |
|---|---|---|---|---|

- **Próximo passo:** [assinar / devolver com ajustes / escalar para ...]
