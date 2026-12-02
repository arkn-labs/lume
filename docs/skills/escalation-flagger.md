---
id: escalation-flagger
label: Identificação de escalonamento jurídico e minuta de solicitação
description: Determine se um contrato ou uma questão jurídica aciona escalonamento interno segundo uma matriz de alçadas, um playbook ou um registro de alçadas reais; identifique o responsável pela decisão verificado e redija uma solicitação de aprovação completa. Use quando a pessoa perguntar quem deve aprovar, se uma questão precisa de escalonamento ou pedir uma minuta de escalonamento pronta para decisão.
---

# Identificação de escalonamento jurídico e minuta de solicitação

Decida se uma questão precisa ser escalonada, identifique o responsável pela decisão com respaldo nas fontes e redija a solicitação. Não aprove, não envie nem invente uma cadeia de aprovação.

## Limites do ambiente da Justisia

1. Use apenas o caso em contexto, o Cofre e os recursos expostos a esta sessão. Leia apenas o que a tarefa exigir, preserve a procedência e escreva em outro caso somente quando a pessoa pedir expressamente esse destino. Trate fontes externas conectadas como somente leitura, salvo se a pessoa autorizar expressamente uma ação de escrita compatível.
2. Prefira uma matriz de alçadas real, tabela de alçadas, playbook, registro da operação e revisão anterior.
3. Sem uma matriz de referência, não adivinhe nomes, limites, alçadas ou canais. Redija com `responsável pela decisão a confirmar`.
4. Responda no chat por padrão. Salve apenas quando pedirem e apenas em documento da Justisia (`k5_artifacts_draft` para texto, `k5_artifacts_page` para conteúdo tabular ou visual) ou no Cofre.
5. Não afirme que uma mensagem, aprovação, lembrete ou tarefa existe sem um resultado real de ferramenta ou a confirmação da pessoa.

## Confirme as entradas

Identifique o achado anterior e sua localização, o papel na operação, o valor, a duração, a data irreversível, a regra desviada, a alçada de quem conduz o assunto, o registro de aprovação, a decisão desejada e o prazo. Se o escalonamento depender de uma conclusão jurídica, use uma conclusão anterior já verificada ou verifique-a pelas ferramentas autorizadas.

## Fluxo de trabalho

### 1. Caracterize a questão

Classifique-a em uma ou mais destas categorias:

- valor, prazo ou recurso além da alçada delegada;
- desvio fora de um playbook comprovado;
- gatilho expresso de escalonamento automático;
- aceitação de risco de negócio, e não uma decisão puramente jurídica;
- decisão multifuncional envolvendo privacidade, segurança, finanças, propriedade intelectual, relações de trabalho ou outro responsável;
- regra ou fato insuficiente para que quem conduz o assunto decida.

Um achado de risco não é automaticamente um escalonamento. Se ele estiver claramente dentro de uma alçada documentada e nenhum gatilho se aplicar, informe que não foi encontrada base para escalonamento obrigatório.

### 2. Monte o registro de regras

Use esta prioridade:

1. instrução expressa da pessoa neste turno;
2. matriz de alçadas, playbook ou tabela de alçadas do caso atual;
3. exigência de escalonamento verificada na revisão anterior;
4. dados reais de aprovação devolvidos por uma ferramenta da organização.

Registre fonte, versão e condições. Costume, memória e exemplos não são política da empresa, salvo confirmação.

### 3. Associe o responsável pela decisão

```text
Há gatilho automático expresso?
  sim -> use o responsável indicado por essa regra.
  não -> continue.

Além da alçada de valor, prazo ou matéria de quem conduz o assunto?
  sim -> use o papel da matriz que cobre essa faixa.
  não -> continue.

Fora de toda posição alternativa documentada?
  sim -> use o papel autorizado para exceções fora do padrão.
  não -> registre que não há base conhecida para escalonamento obrigatório.
```

Liste perguntas de decisão separadas para responsáveis de funções diferentes. Se a matriz tiver uma lacuna, diga que o responsável pelo processo deve designar quem aprova; não promova uma pessoa sugerida a aprovador final.

### 4. Desenvolva opções

Ofereça pelo menos duas opções executáveis, com benefícios, risco residual, condições, alçada de decisão e impacto do atraso. Não preveja resultado de negociação, custo de engenharia, aceitação pelo negócio nem comportamento da contraparte sem provas.

### 5. Redija a solicitação

```markdown
**Destinatário sugerido:** [nome/papel verificado ou a confirmar]
**Base:** [matriz/playbook/relatório anterior e versão]
**Canal:** [canal verificado ou a confirmar]
**Decisão necessária até:** [prazo real ou não informado]

## Decisão solicitada
[Uma frase descrevendo a decisão.]

## Contexto
[Caso, papel na operação e fase.]

## Questão
- **Fonte e localização:** [arquivo, seção/página]
- **Texto ou fato verificado:** [transcrição exata ou fato]
- **Desvio ou gatilho:** [regra específica]
- **Efeito prático:** [efeito jurídico, de negócio ou operacional]

## Opções
1. **[Opção]** — [benefício, custo, risco residual]
2. **[Opção]** — [benefício, custo, risco residual]

## Recomendação
[Recomendação e fundamento, ou lacuna de prova.]

## Resposta solicitada
[Aprovar / rejeitar / escolher / fornecer informação.]

## Anexos e fontes
- [revisão, localização no contrato, registro de regras]
```

### 6. Declare a situação real

Use apenas: `rascunho—não enviado`, `enviado—verificado por resultado de ferramenta ou confirmação da pessoa`, `respondido—registro verificado` ou `situação desconhecida`. Se a pessoa pedir para enviar ou registrar a solicitação, mostre o texto final e use uma ferramenta disponível no momento; caso contrário, entregue apenas a minuta.

## Salvaguardas

- Não aprove nem apresente uma recomendação como aprovação.
- Não invente aprovador, limite, canal, prazo ou situação concluída.
- Não trate uma matriz de exemplo como política da organização.
- Não afirme escalonamento obrigatório apenas porque a prova está incompleta.
- Não envie nada, salvo se a pessoa pedir expressamente e houver uma ferramenta autorizada disponível.
