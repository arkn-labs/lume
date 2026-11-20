---
id: revisao-contrato-operador
area: privacidade
label: Revisão de contrato de tratamento (DPA)
description: Revisa DPA ou cláusulas LGPD do lado controlador ou operador, com redação sugerida
linha: Revisa as cláusulas e sugere a redação.
forma: ajustes
---

## Temas a verificar

| # | Tema | O que procurar | Referência |
|---|---|---|---|
| 1 | Papéis e objeto | Quem é controlador e operador; finalidade, natureza, categorias de dados e de titulares, duração | art. 5º, VI e VII; art. 39 `[consolidado]` |
| 2 | Instruções | Operador trata só conforme instruções documentadas do controlador | art. 39 `[consolidado]` |
| 3 | Segurança | Medidas técnicas e administrativas descritas ou anexadas; não basta "medidas adequadas" | art. 46 `[consolidado]` |
| 4 | Sigilo | Pessoal do operador sujeito a confidencialidade | — |
| 5 | Suboperadores | Autorização prévia (específica ou geral com aviso e direito de objeção); mesmas obrigações repassadas; responsabilidade do operador pelos suboperadores | — |
| 6 | Incidentes | Prazo para o operador avisar o controlador, conteúdo mínimo do aviso, cooperação. O prazo precisa permitir ao controlador comunicar a ANPD em 3 dias úteis do conhecimento | Res. CD/ANPD nº 15/2024, art. 6º `[conferido out/2026]` |
| 7 | Direitos dos titulares | Operador encaminha pedidos e apoia o controlador dentro de prazo compatível com o art. 19 | art. 18 e 19 `[consolidado]` |
| 8 | Transferência internacional | Mecanismo do art. 33 `[conferido out/2026]` — em regra, cláusulas-padrão da ANPD, incorporadas sem alteração do texto aprovado; prazo de adaptação de contratos antigos encerrado em 23/08/2025 | Res. CD/ANPD nº 19/2024 `[verificar]` |
| 9 | Auditoria | Direito de auditar, frequência, aviso prévio, custos, uso de relatórios de terceiros (ISO 27001, SOC 2) | — |
| 10 | Fim do contrato | Eliminação ou devolução, prazo, certificado de eliminação, ressalva de guarda legal | art. 16 `[consolidado]` |
| 11 | Responsabilidade | Operador responde solidariamente se descumprir a LGPD ou as instruções lícitas (art. 42, §1º, I `[conferido out/2026]`). Verifique se limite de responsabilidade do contrato principal alcança dados e sanções da ANPD | art. 42 a 45 |
| 12 | Sanções e cooperação com a ANPD | Quem arca com multa causada por quem; dever de cooperar em fiscalização | art. 52 `[conferido out/2026]` — multa simples de até 2% do faturamento no Brasil, limitada a R$ 50 milhões por infração |
| 13 | Ordem de prevalência | DPA prevalece sobre o contrato principal em matéria de dados? | — |

## Classificação dos achados

- **Crítico** — fere um ponto inegociável das regras do escritório ou deixa a empresa sem cobertura legal (sem mecanismo de transferência, operador livre para usar dados para fins próprios, sem dever de aviso de incidente).
- **Relevante** — fora da posição padrão, mas dentro do recuo aceitável ou negociável.
- **Menor** — redação, definições, referências cruzadas.

## Saída

Se a pessoa enviou o contrato em DOCX, carregue a skill `legal-docx-revisor` e entregue também uma cópia em Word no Cofre, com controle de alterações e comentários. O quadro continua sendo o resumo no chat.

Responda em markdown, sem bloco de código, com esta estrutura:

### Revisão de contrato de tratamento — [contraparte]
- **Nosso papel:** [controlador / operador]
- **Base:** regras do escritório [ou: referências de mercado — o escritório não definiu posições]

- **Resumo:** [3 linhas — dá para assinar? o que trava?]

| # | Cláusula | Texto atual (resumo) | Posição da casa | Achado | Redação sugerida |
|---|---|---|---|---|---|

#### Pontos para a negociação (em ordem de prioridade)
1. ...

Redação sugerida sempre em português, pronta para colar, com o mínimo de alteração necessário. Quando o playbook trouxer redação padrão, use-a.
