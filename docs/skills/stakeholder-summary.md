---
id: stakeholder-summary
label: Resumo para interessados na área de negócio
description: Traduz uma revisão de contrato, análise jurídica ou relatório de risco já existente em um resumo curto voltado à área de negócio, com situação da decisão, impacto prático, ações e situação verificada de aprovação ou escalonamento. Use quando a pessoa pedir um resumo de negócio, atualização executiva, explicação para compras, resumo em linguagem simples ou uma versão para interessados de fora da área jurídica.
---

# Resumo para interessados

Transforme trabalho jurídico concluído em um apoio conciso à decisão. Condense e traduza a análise de origem; não revise de novo, silenciosamente, o contrato de origem nem transforme uma avaliação preliminar em aprovação final.

## Limites do ambiente da Justisia

1. Use apenas o caso em contexto, o Cofre e os recursos disponibilizados nesta sessão. Leia apenas o que a tarefa exigir, preserve a procedência e escreva em outro caso apenas quando a pessoa solicitar expressamente esse destino. Trate as fontes externas conectadas como somente leitura, salvo se a pessoa autorizar expressamente uma ação de escrita suportada.
2. Não varra material sem relação com o pedido nem misture silenciosamente fatos de casos.
3. Se não houver material do caso disponível, trabalhe com a conversa atual e o relatório de origem fornecido. Se não houver revisão de origem, peça-a ou encaminhe à skill de revisão pertinente.
4. Por padrão, responda no chat. Grave um arquivo apenas quando a pessoa pedir ou quando for necessário um entregável do caso, e apenas em documento da Justisia (k5_artifacts_draft para texto, k5_artifacts_page para conteúdo tabular ou visual) ou no Cofre, conforme as regras de acesso da Justisia.

## Confirme o enquadramento

Extraia, e pergunte apenas quando uma omissão alterar de forma relevante o resumo:

- o relatório de origem, a versão e a data;
- o público e a decisão que ele precisa tomar;
- o papel da empresa na transação;
- a distribuição pretendida;
- prova real de qualquer aprovação, escalonamento, lembrete ou ação de acompanhamento alegados.

Se o destino puder ir além do público original, confidencial ou protegido, avise que a distribuição pode afetar a confidencialidade ou as proteções jurídicas. Ofereça uma versão interna, uma versão externa sanitizada ou ambas. Não prometa que um simples rótulo crie ou preserve o sigilo profissional.

## Fluxo de trabalho

### 1. Fixe o registro de origem

Separe fatos verificados, juízos jurídicos ou contratuais, juízos de negócio, incógnitas e ações recomendadas mas não concluídas. Exponha contradições relevantes ou citações sem respaldo em vez de corrigi-las silenciosamente.

### 2. Calibre para o público

| Público | Priorize |
|---|---|
| Compras ou responsável de negócio | possibilidade de seguir, preço, prazo, renovação, saída, ações operacionais |
| Financeiro | compromisso total, alterações de preço, pagamento, créditos, exposição de responsabilidade |
| Segurança ou equipe técnica | fluxo de dados, acesso, fornecedores, retenção, exclusão, resiliência |
| Executivo | decisão, risco relevante, recursos, reputação, impacto regulatório |

Mantenha a perspectiva da transação adotada na origem. Um resumo do lado do comprador deve explicar o que o negócio recebe e aceita; um resumo do lado do vendedor deve explicar o que ele promete e a que continua exposto.

### 3. Escolha uma situação

Use uma destas:

- `Seguir sob as condições indicadas`
- `Alterações ou mais informações necessárias`
- `Pausar e escalonar para decisão`

Use `Não foi possível determinar pelo material de origem` quando nenhuma tiver respaldo. Nunca traduza a situação como “aprovado”, “pronto para assinar” ou afirmação equivalente, a menos que o registro prove que uma pessoa autorizada aprovou.

### 4. Traduza sem distorcer

- Explique as consequências práticas em linguagem simples.
- Preserve condições, exceções e limites de tempo. Parafraseie com exatidão em vez de truncar uma citação condicional.
- Não acrescente riscos, fontes de autoridade, responsáveis, prazos ou estados de conclusão ausentes do trabalho de origem.
- Mantenha os links de origem e a procedência de qualquer fonte de autoridade que continue importante para a decisão.

### 5. Concilie ações e escalonamentos

Antes de dizer que um item foi escalonado, acompanhado, salvo, enviado ou agendado, encontre um arquivo, resultado de ferramenta ou confirmação da pessoa que o comprove. Caso contrário, apresente-o como ação em aberto.

Elimine duplicidades entre todos os aprovadores ou destinatários de escalonamento indicados na origem. Para cada destinatário, registre uma destas opções: concluído, redigido mas não enviado, não iniciado ou desconhecido. Se a revisão de origem indicar `N` destinatários e apenas `M` tiverem prova de encaminhamento, informe `M de N encaminhados` e liste os demais. Não dê a entender que o encaminhamento está completo porque existe um pedido de aprovação.

## Saída

Mantenha a narrativa com menos de 200 palavras, salvo pedido diverso da pessoa. A conciliação dos escalonamentos pode ficar fora desse limite.

```markdown
**[Caso / contraparte]** — [Seguir sob condições | Alterações ou informações necessárias | Pausar e escalonar]

[Um parágrafo: o que é isto, a finalidade de negócio e a situação atual.]

[Um parágrafo: a consequência prática ou surpresa mais importante.]

**O que você precisa fazer**
- [ ] [No máximo três ações, com responsável ou data apenas quando conhecidos]

**Situação de aprovação e escalonamento**
- [concluído / rascunho / não iniciado / desconhecido] [destinatário ou questão] — [motivo]

**Base e limites:** [relatório/versão de origem; lacunas relevantes; limite da revisão]
```

Omita seções vazias em vez de encher o resumo.

## Salvaguardas

- Não revise de novo o contrato dentro desta skill.
- Não apresente a alegação de uma parte como fato verificado.
- Não invente aprovação, acompanhamento, prazo ou responsável.
- Não remova limitação que possa alterar a decisão do interessado.
- Não tome a decisão final no lugar de um responsável jurídico ou de negócio autorizado.
