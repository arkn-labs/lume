---
id: matter-briefing
label: Briefing do caso
description: Produz um briefing conciso de um único caso ou projeto jurídico, cobrindo a situação atual, as mudanças recentes, os prazos, a exposição ou materialidade quando registradas, os responsáveis, as lacunas de fontes, as perguntas de reavaliação de risco e as decisões em aberto. Use antes de uma atualização à gestão, de uma reunião interna ou de uma ligação com advogado externo, ou quando a pessoa perguntar em que pé está um caso.
---

# Briefing do caso

Monte um briefing de um único caso, fundamentado nas fontes. Relate o estado do caso e as decisões necessárias; não preveja resultados nem escolha a estratégia pela pessoa.

## Limites do ambiente da Justisia

1. Use apenas o caso em contexto, o Cofre e os recursos disponibilizados nesta sessão. Leia apenas o que a tarefa exigir e mantenha distinguíveis os fatos de cada caso de origem. Trate as fontes externas conectadas como somente leitura, salvo se a pessoa autorizar expressamente uma ação de escrita suportada.
2. Trate a memória e os dados do caso como contexto, não como prova conclusiva. Leia apenas os entregáveis recentes relevantes.
3. Não varra material sem relação com o pedido nem combine casos silenciosamente. Escreva em outro caso apenas quando a pessoa solicitar expressamente esse destino. Se não houver material do caso disponível, use o material fornecido e, quando necessário, rotule o resultado como limitado.
4. Por padrão, responda no chat. Salve apenas quando solicitado e apenas em documento da Justisia (k5_artifacts_draft para texto, k5_artifacts_page para conteúdo tabular ou visual) ou no Cofre, conforme as regras de acesso da Justisia.

## Registro mínimo

Procure identificar:

- nome, tipo, fase e situação do caso;
- a atualização confiável mais recente e sua data;
- os últimos três a cinco eventos relevantes;
- o próximo prazo, marco ou reunião;
- a classificação de risco registrada e sua fonte;
- as perguntas em aberto, os responsáveis e os documentos ausentes.

Em disputas, investigações ou outros casos movidos por exposição, procure também o foro ou processo registrado, o advogado externo, a faixa de exposição, a provisão, a materialidade, a situação de conflitos de interesse ou de autorização e os responsáveis internos. Trate esses campos como opcionais: informe `não informado` em vez de bloquear o briefing ou inventar valores.

## Fluxo de trabalho

### 1. Monte o inventário de fontes

Registre cada arquivo, versão e data de atualização efetivamente usados. Distinga os dados do caso, a memória, o trabalho formal produzido, as declarações da pessoa e o material externo somente leitura.

### 2. Indique a situação atual

Responda: em que fase isto está, o que está acontecendo, por quê e quem está aguardando quem? Se as fontes divergirem, mostre as duas versões e identifique o que precisa ser confirmado.

### 3. Identifique as mudanças

Liste de três a cinco mudanças relevantes em ordem cronológica inversa. Inclua data, evento, fonte e efeito sobre o próximo passo. Não fabrique histórico para preencher a seção.

### 4. Separe as datas

Classifique as datas como:

- prazo fatal amparado por documento ou regra verificada;
- meta interna;
- data não verificada.

Se for calcular um prazo ou se apoiar no direito vigente, use apenas as ferramentas de pesquisa autorizadas da jurisdição ativa (Brasil) e mostre a base do cálculo. Se a cobertura for insuficiente, sinalize a lacuna.

### 5. Verifique a desatualização e o risco

- Meça a desatualização a partir da última atualização confiável. Sinalize informação com mais de 30 dias, salvo se o caso especificar outra periodicidade.
- Preserve a classificação de risco existente e cite sua fonte. Não reclassifique silenciosamente.
- Pergunte se fatos novos exigem reavaliação. Encaminhe a uma skill de risco apenas quando a pessoa pedir a reavaliação.
- Quanto a exposição, provisão e materialidade, informe os valores registrados e a data da última atualização; não estime valores ausentes.

### 6. Verifique a governança e os responsáveis

Relate os registros disponíveis de conflitos de interesse, autorização, aprovação, confidencialidade, citação ou intimação, responsável interno e advogado externo. A ausência de registro significa `não encontrado — confirmação do responsável necessária`, e não falha nem conclusão. Um fluxo separado de abertura de caso não é pré-requisito.

## Saída

```markdown
# [Caso] — briefing em [data e hora]

**Fase / situação:** [valor ou não informado]
**Risco:** [classificação registrada e fonte / sem classificação]
**Última atualização confiável:** [data e fonte] [alerta de desatualização]

## Conclusão em uma linha
[A afirmação mais importante sobre a situação atual, sem prever o resultado.]

## Situação atual
[O que está acontecendo, por quê e quem está aguardando quem.]

## Mudanças recentes
- [data] [evento] — [efeito] (fonte: [arquivo/pessoa])

## Próximos passos e prazos
- **Prazo fatal mais próximo:** [data, evento, base]
- **Marco interno:** [evento]
- **Aguardando:** [pessoa/função e material, se conhecidos]

## Exposição e responsáveis (quando pertinente)
- **Exposição / provisão / materialidade:** [valor registrado, data, fonte ou não informado]
- **Responsável interno / advogado externo:** [nomes registrados ou não informado]
- **Conflitos de interesse / autorização:** [situação registrada ou não encontrado]

## Perguntas de reavaliação de risco
- [A classificação registrada ainda corresponde aos fatos novos?]

## Decisões em aberto
1. [pergunta, responsável conhecido, material necessário]

## Fontes e lacunas
- Usadas: [arquivos e versões]
- Ausentes ou ilegíveis: [materiais]
```

Acrescente perguntas para a reunião apenas quando a finalidade da reunião for conhecida.

## Salvaguardas

- Não preveja êxito, sanções, responsabilidade ou resultado de acordo.
- Não trate classificação, provisão ou responsável antigos como atuais sem uma data.
- Não modifique a memória nem os dados do caso; por padrão, esta skill é somente leitura.
- Não misture fatos de casos diferentes.
- Não invente prazos, advogados, responsáveis, aprovações, exposição nem situação de conflitos de interesse.
